import { useSyncExternalStore } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { ocrWanted, onOcrMessage, resetOcr, setOcrTransport, subscribeOcr } from '../lib/ocr';
import { OCR_ENGINE_HTML } from '../lib/ocrEngine';

/** WebView oculta donde se hace el OCR de los recibos (solo se monta al usarlo). */
export function OcrHost() {
  const wanted = useSyncExternalStore(subscribeOcr, ocrWanted, ocrWanted);
  if (!wanted) return null;
  return (
    <View style={{ position: 'absolute', width: 1, height: 1, opacity: 0, left: -10, top: -10 }} pointerEvents="none">
      <WebView
        ref={(w: { injectJavaScript: (js: string) => void } | null) => {
          setOcrTransport(w ? (msg) => w.injectJavaScript(`window.__ocr(${msg});true;`) : null);
        }}
        source={{ html: OCR_ENGINE_HTML, baseUrl: 'https://localhost/' }}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        cacheEnabled
        onMessage={(e) => onOcrMessage(e.nativeEvent.data)}
        onContentProcessDidTerminate={resetOcr}
        onRenderProcessGone={resetOcr}
        style={{ width: 1, height: 1 }}
      />
    </View>
  );
}
