package com.auradsp.player;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AuraMediaPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
