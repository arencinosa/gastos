import { useSyncExternalStore } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { kdfWanted, onKdfMessage, resetKdf, setKdfTransport, subscribeKdf } from '../lib/kdf';
import { KDF_ENGINE_HTML } from '../lib/scryptEngine';

/** WebView oculta donde se calcula scrypt al entrar (ver lib/kdf.ts). */
export function KdfHost() {
  const wanted = useSyncExternalStore(subscribeKdf, kdfWanted, kdfWanted);
  if (!wanted) return null;
  return (
    <View style={{ position: 'absolute', width: 1, height: 1, opacity: 0, left: -10, top: -10 }} pointerEvents="none">
      <WebView
        ref={(w: { injectJavaScript: (js: string) => void } | null) => {
          setKdfTransport(w ? (msg) => w.injectJavaScript(`window.__kdf(${msg});true;`) : null);
        }}
        source={{ html: KDF_ENGINE_HTML, baseUrl: 'https://localhost/' }}
        originWhitelist={['*']}
        javaScriptEnabled
        cacheEnabled={false}
        onMessage={(e) => onKdfMessage(e.nativeEvent.data)}
        onContentProcessDidTerminate={resetKdf}
        onRenderProcessGone={resetKdf}
        style={{ width: 1, height: 1 }}
      />
    </View>
  );
}
