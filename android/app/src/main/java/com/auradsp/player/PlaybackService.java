package com.auradsp.player;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaMetadataRetriever;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;

/**
 * Фоновое воспроизведение: служба переднего плана с медиа-сессией и уведомлением.
 * Звук считает WebView (Web Audio), служба держит процесс живым, показывает кнопки в шторке и на экране
 * блокировки и принимает кнопки гарнитуры. Команды уходят в JS через {@link Listener}.
 */
public class PlaybackService extends Service {
    public interface Listener { void onAction(String action, double positionSec); }

    static volatile Listener listener;
    static volatile PlaybackService instance;

    private static final String CHANNEL = "aura_playback";
    private static final int NOTIF_ID = 4711;
    private static final String A_PLAY = "com.auradsp.player.PLAY";
    private static final String A_PAUSE = "com.auradsp.player.PAUSE";
    private static final String A_NEXT = "com.auradsp.player.NEXT";
    private static final String A_PREV = "com.auradsp.player.PREV";

    private MediaSession session;
    private PowerManager.WakeLock wakeLock;
    private AudioManager audio;
    private AudioFocusRequest focusRequest;
    private boolean hasFocus = false;
    private boolean pausedByFocus = false;
    private boolean receiverRegistered = false;

    private String title = "";
    private String artist = "";
    private String uri = null;
    private String coverKey = null;
    private Bitmap cover = null;
    private boolean playing = false;
    private double positionSec = 0, durationSec = 0, rate = 1;
    private boolean inForeground = false;

    private final BroadcastReceiver receiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            String a = intent.getAction();
            if (a == null) return;
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(a)) { emit("pause"); return; }
            switch (a) {
                case A_PLAY: emit("play"); break;
                case A_PAUSE: emit("pause"); break;
                case A_NEXT: emit("next"); break;
                case A_PREV: emit("prev"); break;
                default: break;
            }
        }
    };

    private final AudioManager.OnAudioFocusChangeListener focusListener = change -> {
        if (change == AudioManager.AUDIOFOCUS_LOSS) {
            hasFocus = false; pausedByFocus = false;
            emit("pause");
        } else if (change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
            if (playing) { pausedByFocus = true; emit("pause"); }
        } else if (change == AudioManager.AUDIOFOCUS_GAIN) {
            if (pausedByFocus) { pausedByFocus = false; emit("play"); }
        }
    };

    private static void emit(String action) { emit(action, 0); }
    private static void emit(String action, double pos) {
        Listener l = listener;
        if (l != null) l.onAction(action, pos);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        audio = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        createChannel();
        session = new MediaSession(this, "AURA DSP");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { emit("play"); }
            @Override public void onPause() { emit("pause"); }
            @Override public void onSkipToNext() { emit("next"); }
            @Override public void onSkipToPrevious() { emit("prev"); }
            @Override public void onSeekTo(long pos) { emit("seekTo", pos / 1000.0); }
            @Override public void onStop() { emit("pause"); }
        });
        session.setActive(true);
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "AuraDsp:playback");
            wakeLock.setReferenceCounted(false);
        }
        IntentFilter f = new IntentFilter();
        f.addAction(A_PLAY); f.addAction(A_PAUSE); f.addAction(A_NEXT); f.addAction(A_PREV);
        f.addAction(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(receiver, f, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(receiver, f);
        receiverRegistered = true;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || !handle(intent)) {
            if (!inForeground) stopSelf();
        }
        return START_NOT_STICKY;
    }

    /** Обрабатывает команду плагина. Вызывается и из onStartCommand, и напрямую (когда служба уже работает). */
    boolean handle(Intent intent) {
        String act = intent.getAction();
        if ("stop".equals(act)) {
            playing = false;
            abandonFocus();
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
            stopForeground(true);
            inForeground = false;
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(NOTIF_ID);
            stopSelf();
            return true;
        }
        if (!"update".equals(act)) return false;
        title = nz(intent.getStringExtra("title"));
        artist = nz(intent.getStringExtra("artist"));
        String newUri = intent.getStringExtra("uri");
        boolean pl = intent.getBooleanExtra("playing", false);
        positionSec = intent.getDoubleExtra("position", 0);
        durationSec = intent.getDoubleExtra("duration", 0);
        rate = intent.getDoubleExtra("rate", 1);
        loadCover(newUri);
        applyState(pl);
        return true;
    }

    private static String nz(String s) { return s == null ? "" : s; }

    private void loadCover(String newUri) {
        if (newUri == null || newUri.isEmpty()) { uri = null; coverKey = null; cover = null; return; }
        if (newUri.equals(coverKey)) return;
        coverKey = newUri; uri = newUri; cover = null;
        MediaMetadataRetriever r = new MediaMetadataRetriever();
        try {
            r.setDataSource(this, Uri.parse(newUri));
            byte[] pic = r.getEmbeddedPicture();
            if (pic != null) {
                BitmapFactory.Options o = new BitmapFactory.Options();
                o.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(pic, 0, pic.length, o);
                int s = 1;
                while (o.outWidth / (s * 2) >= 512 && o.outHeight / (s * 2) >= 512) s *= 2;
                o = new BitmapFactory.Options();
                o.inSampleSize = s;
                cover = BitmapFactory.decodeByteArray(pic, 0, pic.length, o);
            }
        } catch (Exception ignored) {
            cover = null;
        } finally {
            try { r.release(); } catch (Exception ignored) { }
        }
    }

    private void applyState(boolean nowPlaying) {
        playing = nowPlaying;
        MediaMetadata.Builder mb = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, (long) (durationSec * 1000));
        if (cover != null) mb.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, cover);
        session.setMetadata(mb.build());

        long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
            | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SEEK_TO | PlaybackState.ACTION_STOP;
        PlaybackState st = new PlaybackState.Builder()
            .setActions(actions)
            .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, (long) (positionSec * 1000), playing ? (float) rate : 0f, SystemClock.elapsedRealtime())
            .build();
        session.setPlaybackState(st);

        Notification n = buildNotification();
        if (playing) {
            requestFocus();
            if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire(6 * 60 * 60 * 1000L);
            try {
                if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIF_ID, n, 2 /* FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK */);
                else startForeground(NOTIF_ID, n);
                inForeground = true;
            } catch (Exception e) {
                // системе не нравится запуск из фона — просто покажем уведомление
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) nm.notify(NOTIF_ID, n);
            }
        } else {
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
            if (inForeground) {
                if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_DETACH); else stopForeground(false);
                inForeground = false;
            }
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(NOTIF_ID, n);
            if (!pausedByFocus) abandonFocus();
        }
    }

    private void requestFocus() {
        if (hasFocus || audio == null) return;
        int res;
        if (Build.VERSION.SDK_INT >= 26) {
            AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();
            focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(attrs).setOnAudioFocusChangeListener(focusListener).build();
            res = audio.requestAudioFocus(focusRequest);
        } else {
            res = audio.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
        }
        hasFocus = res == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
    }

    private void abandonFocus() {
        if (audio == null || !hasFocus) return;
        if (Build.VERSION.SDK_INT >= 26) { if (focusRequest != null) audio.abandonAudioFocusRequest(focusRequest); }
        else audio.abandonAudioFocus(focusListener);
        hasFocus = false;
    }

    private PendingIntent action(String name, int code) {
        Intent i = new Intent(name).setPackage(getPackageName());
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        return PendingIntent.getBroadcast(this, code, i, flags);
    }

    private Notification buildNotification() {
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent content = open == null ? null : PendingIntent.getActivity(this, 0, open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_stat_aura)
            .setContentTitle(title.isEmpty() ? "AURA DSP" : title)
            .setContentText(artist)
            .setContentIntent(content)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setOngoing(playing)
            .setCategory(Notification.CATEGORY_TRANSPORT);
        if (cover != null) b.setLargeIcon(cover);
        b.addAction(new Notification.Action.Builder(android.R.drawable.ic_media_previous, "Назад", action(A_PREV, 1)).build());
        if (playing) b.addAction(new Notification.Action.Builder(android.R.drawable.ic_media_pause, "Пауза", action(A_PAUSE, 2)).build());
        else b.addAction(new Notification.Action.Builder(android.R.drawable.ic_media_play, "Играть", action(A_PLAY, 3)).build());
        b.addAction(new Notification.Action.Builder(android.R.drawable.ic_media_next, "Вперёд", action(A_NEXT, 4)).build());
        b.setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2));
        return b.build();
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Воспроизведение", NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("Управление музыкой из шторки и с экрана блокировки");
        ch.setShowBadge(false);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(ch);
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // пользователь смахнул приложение из списка недавних: музыка играть не должна
        emit("pause");
        stopSelf();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        instance = null;
        if (receiverRegistered) { try { unregisterReceiver(receiver); } catch (Exception ignored) { } receiverRegistered = false; }
        abandonFocus();
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        if (session != null) { session.setActive(false); session.release(); session = null; }
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
