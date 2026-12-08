package com.auradsp.player;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.util.Size;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;

import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Мост между веб-плеером и Android:
 *  — треки из библиотеки телефона (MediaStore) и из выбранных папок (Storage Access Framework);
 *  — отдача файлов и обложек веб-части по адресу https://localhost/_aura/…;
 *  — служба фонового воспроизведения с уведомлением;
 *  — сохранение обработанного WAV в «Музыка/AURA DSP»;
 *  — цвет системных панелей под тему приложения.
 */
@CapacitorPlugin(
    name = "AuraMedia",
    permissions = {
        @Permission(alias = "audio33", strings = { Manifest.permission.READ_MEDIA_AUDIO }),
        @Permission(alias = "audioLegacy", strings = { Manifest.permission.READ_EXTERNAL_STORAGE }),
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class AuraMediaPlugin extends Plugin {
    private static final String[] AUDIO_EXT = { ".mp3", ".flac", ".wav", ".m4a", ".aac", ".ogg", ".oga", ".opus", ".wma", ".amr", ".mka" };
    private static final int MAX_DEPTH = 16;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<String, Export> exports = new HashMap<>();

    private static class Export {
        Uri uri; OutputStream out; File file; String display;
    }

    // ---------------------------------------------------------------- жизненный цикл

    @Override
    public void load() {
        PlaybackService.listener = (action, pos) -> {
            JSObject o = new JSObject();
            o.put("action", action);
            o.put("position", pos);
            notifyListeners("mediaAction", o);
        };
        // отдаём файлы и обложки веб-части; всё остальное обрабатывает стандартный клиент Capacitor
        bridge.setWebViewClient(new BridgeWebViewClient(bridge) {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                String path = u.getPath();
                if (path != null && path.startsWith("/_aura/")) return serve(u, path);
                return super.shouldInterceptRequest(view, request);
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        PlaybackService.listener = null;
        for (Export e : exports.values()) closeQuietly(e.out);
        exports.clear();
        super.handleOnDestroy();
    }

    // ---------------------------------------------------------------- доступ к музыке

    private String audioAlias() { return Build.VERSION.SDK_INT >= 33 ? "audio33" : "audioLegacy"; }
    private boolean hasAudio() { return getPermissionState(audioAlias()) == PermissionState.GRANTED; }

    private JSObject audioStatus() {
        JSObject o = new JSObject();
        o.put("granted", hasAudio());
        return o;
    }

    @PluginMethod
    public void audioAccess(PluginCall call) { call.resolve(audioStatus()); }

    @PluginMethod
    public void requestAudioAccess(PluginCall call) {
        if (hasAudio()) { call.resolve(audioStatus()); return; }
        requestPermissionForAlias(audioAlias(), call, "audioPermissionResult");
    }

    @PermissionCallback
    private void audioPermissionResult(PluginCall call) { call.resolve(audioStatus()); }

    @PluginMethod
    public void requestNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) { call.resolve(); return; }
        requestPermissionForAlias("notifications", call, "notificationsResult");
    }

    @PermissionCallback
    private void notificationsResult(PluginCall call) { call.resolve(); }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) { call.reject("Не удалось открыть настройки"); }
    }

    // ---------------------------------------------------------------- библиотека телефона

    /** Все треки из MediaStore. minSeconds — отсекает рингтоны и звуки уведомлений. */
    @PluginMethod
    public void scanDevice(PluginCall call) {
        if (!hasAudio()) { call.reject("Нет доступа к музыке", "NO_PERMISSION"); return; }
        final int minMs = Math.max(0, call.getInt("minSeconds", 30)) * 1000;
        new Thread(() -> {
            try {
                JSArray out = new JSArray();
                Uri base = Build.VERSION.SDK_INT >= 29
                    ? MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL)
                    : MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;
                String[] cols = {
                    MediaStore.Audio.Media._ID, MediaStore.Audio.Media.TITLE, MediaStore.Audio.Media.ARTIST,
                    MediaStore.Audio.Media.ALBUM, MediaStore.Audio.Media.DURATION, MediaStore.Audio.Media.SIZE,
                    MediaStore.Audio.Media.DATE_ADDED, MediaStore.Audio.Media.MIME_TYPE
                };
                String sel = MediaStore.Audio.Media.IS_MUSIC + " != 0 AND " + MediaStore.Audio.Media.DURATION + " >= ?";
                try (Cursor c = getContext().getContentResolver().query(base, cols, sel, new String[] { String.valueOf(minMs) },
                    MediaStore.Audio.Media.TITLE + " COLLATE NOCASE ASC")) {
                    if (c != null) {
                        while (c.moveToNext()) {
                            long id = c.getLong(0);
                            Uri uri = ContentUris.withAppendedId(base, id);
                            JSObject t = new JSObject();
                            t.put("id", "m" + id);
                            t.put("uri", uri.toString());
                            t.put("title", clean(c.getString(1)));
                            String artist = clean(c.getString(2));
                            t.put("artist", "<unknown>".equals(artist) ? "" : artist);
                            t.put("album", clean(c.getString(3)));
                            t.put("duration", c.getLong(4) / 1000.0);
                            t.put("size", c.getLong(5));
                            t.put("addedAt", c.getLong(6) * 1000L);
                            t.put("mime", clean(c.getString(7)));
                            out.put(t);
                        }
                    }
                }
                JSObject res = new JSObject();
                res.put("tracks", out);
                call.resolve(res);
            } catch (SecurityException e) {
                call.reject("Нет доступа к музыке", "NO_PERMISSION");
            } catch (Exception e) {
                call.reject("Не удалось прочитать библиотеку: " + e.getMessage());
            }
        }, "aura-scan-device").start();
    }

    // ---------------------------------------------------------------- папки

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        startActivityForResult(call, i, "pickFolderResult");
    }

    @ActivityCallback
    private void pickFolderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject o = new JSObject(); o.put("cancelled", true); call.resolve(o); return;
        }
        Uri tree = result.getData().getData();
        try {
            getContext().getContentResolver().takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (Exception e) {
            call.reject("Не удалось сохранить доступ к папке"); return;
        }
        JSObject o = new JSObject();
        o.put("cancelled", false);
        o.put("treeUri", tree.toString());
        o.put("name", treeName(tree));
        call.resolve(o);
    }

    private String treeName(Uri tree) {
        try {
            Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
            try (Cursor c = getContext().getContentResolver().query(doc, new String[] { DocumentsContract.Document.COLUMN_DISPLAY_NAME }, null, null, null)) {
                if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
            }
        } catch (Exception ignored) { }
        return "Папка";
    }

    @PluginMethod
    public void releaseFolder(PluginCall call) {
        String tree = call.getString("treeUri");
        if (tree != null) {
            try { getContext().getContentResolver().releasePersistableUriPermission(Uri.parse(tree), Intent.FLAG_GRANT_READ_URI_PERMISSION); }
            catch (Exception ignored) { }
        }
        call.resolve();
    }

    /** Проверка: доступ к папке ещё действует (пользователь мог отозвать его или удалить папку). */
    @PluginMethod
    public void folderAvailable(PluginCall call) {
        String tree = call.getString("treeUri");
        boolean ok = false;
        if (tree != null) {
            Uri t = Uri.parse(tree);
            for (android.content.UriPermission p : getContext().getContentResolver().getPersistedUriPermissions()) {
                if (p.getUri().equals(t) && p.isReadPermission()) { ok = true; break; }
            }
        }
        JSObject o = new JSObject(); o.put("available", ok); call.resolve(o);
    }

    /** Рекурсивно обходит папку. Для уже известных файлов (known) метаданные не читаются заново. */
    @PluginMethod
    public void scanFolder(PluginCall call) {
        final String treeStr = call.getString("treeUri");
        if (treeStr == null) { call.reject("Не указана папка"); return; }
        final int minMs = Math.max(0, call.getInt("minSeconds", 30)) * 1000;
        final Set<String> known = new HashSet<>();
        JSArray k = call.getArray("known");
        if (k != null) for (int i = 0; i < k.length(); i++) { try { known.add(k.getString(i)); } catch (Exception ignored) { } }
        new Thread(() -> {
            try {
                Uri tree = Uri.parse(treeStr);
                ContentResolver cr = getContext().getContentResolver();
                JSArray out = new JSArray();
                int[] seen = { 0 };
                ArrayDeque<String> dirs = new ArrayDeque<>();
                ArrayDeque<Integer> depths = new ArrayDeque<>();
                dirs.add(DocumentsContract.getTreeDocumentId(tree)); depths.add(0);
                String[] cols = {
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_SIZE, DocumentsContract.Document.COLUMN_LAST_MODIFIED
                };
                MediaMetadataRetriever r = new MediaMetadataRetriever();
                try {
                    while (!dirs.isEmpty()) {
                        String dirId = dirs.poll(); int depth = depths.poll();
                        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, dirId);
                        try (Cursor c = cr.query(children, cols, null, null, null)) {
                            if (c == null) continue;
                            while (c.moveToNext()) {
                                String docId = c.getString(0), name = c.getString(1), mime = c.getString(2);
                                if (docId == null || name == null) continue;
                                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                                    if (depth < MAX_DEPTH && !name.startsWith(".")) { dirs.add(docId); depths.add(depth + 1); }
                                    continue;
                                }
                                if (!isAudio(name, mime)) continue;
                                Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, docId);
                                String uriStr = doc.toString();
                                long size = c.isNull(3) ? 0 : c.getLong(3);
                                long mod = c.isNull(4) ? 0 : c.getLong(4);
                                JSObject t = new JSObject();
                                t.put("id", "f" + sha1(uriStr).substring(0, 16));
                                t.put("uri", uriStr);
                                t.put("size", size);
                                t.put("addedAt", mod);
                                t.put("mime", mime == null ? "" : mime);
                                if (known.contains(uriStr)) {
                                    t.put("known", true);
                                    out.put(t);
                                } else {
                                    String title = null, artist = null, album = null; double dur = 0;
                                    try {
                                        r.setDataSource(getContext(), doc);
                                        title = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE);
                                        artist = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST);
                                        album = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM);
                                        String d = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
                                        if (d != null) dur = Long.parseLong(d) / 1000.0;
                                    } catch (Exception ignored) { }
                                    if (dur * 1000 < minMs) { seen[0]++; continue; }
                                    t.put("title", (title == null || title.trim().isEmpty()) ? stripExt(name) : title.trim());
                                    t.put("artist", clean(artist));
                                    t.put("album", clean(album));
                                    t.put("duration", dur);
                                    out.put(t);
                                }
                                seen[0]++;
                                if (seen[0] % 20 == 0) {
                                    JSObject p = new JSObject(); p.put("found", out.length()); p.put("seen", seen[0]);
                                    notifyListeners("scanProgress", p);
                                }
                            }
                        } catch (SecurityException e) {
                            call.reject("Доступ к папке потерян. Выберите её заново.", "NO_ACCESS"); return;
                        } catch (Exception ignored) { /* нечитаемая подпапка пропускается */ }
                    }
                } finally {
                    try { r.release(); } catch (Exception ignored) { }
                }
                JSObject res = new JSObject();
                res.put("tracks", out);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Не удалось прочитать папку: " + e.getMessage());
            }
        }, "aura-scan-folder").start();
    }

    private static boolean isAudio(String name, String mime) {
        if (mime != null && mime.startsWith("audio/")) return true;
        String n = name.toLowerCase(Locale.ROOT);
        for (String e : AUDIO_EXT) if (n.endsWith(e)) return mime == null || !mime.startsWith("video/");
        return false;
    }

    private static String stripExt(String n) { int i = n.lastIndexOf('.'); return i > 0 ? n.substring(0, i) : n; }
    private static String clean(String s) { return s == null ? "" : s.trim(); }
    private static String sha1(String s) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-1").digest(s.getBytes("UTF-8"));
            StringBuilder b = new StringBuilder();
            for (byte x : d) b.append(String.format("%02x", x));
            return b.toString();
        } catch (Exception e) { return Integer.toHexString(s.hashCode()) + "0000000000000000"; }
    }

    // ---------------------------------------------------------------- файлы и обложки для WebView

    private WebResourceResponse serve(Uri u, String path) {
        String raw = u.getQueryParameter("u");
        if (raw == null) return notFound();
        Uri src = Uri.parse(raw);
        if (!ContentResolver.SCHEME_CONTENT.equals(src.getScheme())) return notFound();
        ContentResolver cr = getContext().getContentResolver();
        Map<String, String> h = new HashMap<>();
        h.put("Access-Control-Allow-Origin", "*");
        try {
            if (path.startsWith("/_aura/audio")) {
                InputStream in = cr.openInputStream(src);
                if (in == null) return notFound();
                String mime = cr.getType(src);
                h.put("Cache-Control", "no-store");
                return new WebResourceResponse(mime == null ? "application/octet-stream" : mime, null, 200, "OK", h, in);
            }
            if (path.startsWith("/_aura/art")) {
                int px = 512;
                try { px = Math.min(1024, Math.max(64, Integer.parseInt(String.valueOf(u.getQueryParameter("s"))))); } catch (Exception ignored) { }
                byte[] jpg = artwork(src, px);
                if (jpg == null) return notFound();
                h.put("Cache-Control", "max-age=86400");
                return new WebResourceResponse("image/jpeg", null, 200, "OK", h, new ByteArrayInputStream(jpg));
            }
        } catch (Exception e) {
            return notFound();
        }
        return notFound();
    }

    private static WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
    }

    /** Встроенная обложка файла (или миниатюра MediaStore), уменьшенная до px и сжатая в JPEG. null — обложки нет. */
    private byte[] artwork(Uri src, int px) {
        Bitmap bmp = null;
        MediaMetadataRetriever r = new MediaMetadataRetriever();
        try {
            r.setDataSource(getContext(), src);
            byte[] pic = r.getEmbeddedPicture();
            if (pic != null) {
                BitmapFactory.Options o = new BitmapFactory.Options();
                o.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(pic, 0, pic.length, o);
                int s = 1;
                while (o.outWidth / (s * 2) >= px && o.outHeight / (s * 2) >= px) s *= 2;
                o = new BitmapFactory.Options();
                o.inSampleSize = s;
                bmp = BitmapFactory.decodeByteArray(pic, 0, pic.length, o);
            }
        } catch (Exception ignored) {
        } finally {
            try { r.release(); } catch (Exception ignored) { }
        }
        if (bmp == null && Build.VERSION.SDK_INT >= 29 && "media".equals(src.getAuthority())) {
            try { bmp = getContext().getContentResolver().loadThumbnail(src, new Size(px, px), null); } catch (Exception ignored) { }
        }
        if (bmp == null) return null;
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        bmp.compress(Bitmap.CompressFormat.JPEG, 88, bo);
        return bo.toByteArray();
    }

    // ---------------------------------------------------------------- фоновое воспроизведение

    @PluginMethod
    public void setNowPlaying(PluginCall call) {
        Intent i = new Intent(getContext(), PlaybackService.class).setAction("update");
        i.putExtra("title", call.getString("title", ""));
        i.putExtra("artist", call.getString("artist", ""));
        i.putExtra("uri", call.getString("uri"));
        boolean playing = Boolean.TRUE.equals(call.getBoolean("playing", false));
        i.putExtra("playing", playing);
        double position = call.getDouble("position", 0.0), duration = call.getDouble("duration", 0.0), rate = call.getDouble("rate", 1.0);
        i.putExtra("position", position);
        i.putExtra("duration", duration);
        i.putExtra("rate", rate);
        dispatchToService(i, playing);
        call.resolve();
    }

    @PluginMethod
    public void stopNowPlaying(PluginCall call) {
        dispatchToService(new Intent(getContext(), PlaybackService.class).setAction("stop"), false);
        call.resolve();
    }

    private void dispatchToService(Intent i, boolean mayStart) {
        main.post(() -> {
            PlaybackService s = PlaybackService.instance;
            try {
                if (s != null) s.handle(i);
                else if (mayStart) ContextCompat.startForegroundService(getContext(), i);
            } catch (Exception ignored) { /* запуск из фона запрещён системой — звук продолжит играть без уведомления */ }
        });
    }

    // ---------------------------------------------------------------- сохранение WAV

    @PluginMethod
    public void beginExport(PluginCall call) {
        String name = call.getString("name", "AURA.wav");
        try {
            Export e = new Export();
            ContentResolver cr = getContext().getContentResolver();
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.Audio.Media.DISPLAY_NAME, name);
                v.put(MediaStore.Audio.Media.MIME_TYPE, "audio/wav");
                v.put(MediaStore.Audio.Media.RELATIVE_PATH, Environment.DIRECTORY_MUSIC + "/AURA DSP");
                v.put(MediaStore.Audio.Media.IS_PENDING, 1);
                e.uri = cr.insert(MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), v);
                if (e.uri == null) { call.reject("Не удалось создать файл"); return; }
                e.out = cr.openOutputStream(e.uri);
                e.display = "Музыка/AURA DSP/" + name;
            } else {
                File dir = getContext().getExternalFilesDir(Environment.DIRECTORY_MUSIC);
                if (dir == null) { call.reject("Нет доступного хранилища"); return; }
                e.file = new File(dir, name);
                e.out = new FileOutputStream(e.file);
                e.display = e.file.getAbsolutePath();
            }
            if (e.out == null) { call.reject("Не удалось открыть файл для записи"); return; }
            String id = UUID.randomUUID().toString();
            exports.put(id, e);
            JSObject o = new JSObject(); o.put("id", id); call.resolve(o);
        } catch (Exception ex) {
            call.reject("Не удалось создать файл: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void writeExport(PluginCall call) {
        Export e = exports.get(call.getString("id", ""));
        String data = call.getString("data");
        if (e == null || data == null) { call.reject("Запись не начата"); return; }
        try {
            e.out.write(Base64.decode(data, Base64.DEFAULT));
            call.resolve();
        } catch (Exception ex) {
            call.reject("Ошибка записи (возможно, не хватает места): " + ex.getMessage());
        }
    }

    @PluginMethod
    public void finishExport(PluginCall call) {
        String id = call.getString("id", "");
        Export e = exports.remove(id);
        if (e == null) { call.reject("Запись не начата"); return; }
        boolean cancel = Boolean.TRUE.equals(call.getBoolean("cancel", false));
        closeQuietly(e.out);
        ContentResolver cr = getContext().getContentResolver();
        try {
            if (e.uri != null) {
                if (cancel) cr.delete(e.uri, null, null);
                else { ContentValues v = new ContentValues(); v.put(MediaStore.Audio.Media.IS_PENDING, 0); cr.update(e.uri, v, null, null); }
            } else if (e.file != null && cancel) {
                //noinspection ResultOfMethodCallIgnored
                e.file.delete();
            }
        } catch (Exception ex) {
            call.reject("Не удалось завершить запись: " + ex.getMessage()); return;
        }
        JSObject o = new JSObject(); o.put("location", e.display); call.resolve(o);
    }

    private static void closeQuietly(OutputStream o) { if (o != null) { try { o.close(); } catch (Exception ignored) { } } }

    // ---------------------------------------------------------------- системные панели

    /** Цвет фона под системными панелями и тёмные/светлые значки в них — под текущую тему. */
    @PluginMethod
    public void setChrome(PluginCall call) {
        final String bg = call.getString("background", "#091007");
        final boolean darkIcons = Boolean.TRUE.equals(call.getBoolean("darkIcons", false));
        getActivity().runOnUiThread(() -> {
            try {
                android.view.Window w = getActivity().getWindow();
                int color = Color.parseColor(bg);
                w.getDecorView().setBackgroundColor(color);
                if (Build.VERSION.SDK_INT < 35) { w.setStatusBarColor(color); w.setNavigationBarColor(color); }
                WindowInsetsControllerCompat c = WindowCompat.getInsetsController(w, w.getDecorView());
                c.setAppearanceLightStatusBars(darkIcons);
                c.setAppearanceLightNavigationBars(darkIcons);
            } catch (Exception ignored) { }
        });
        call.resolve();
    }
}
