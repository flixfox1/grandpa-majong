import { common } from '@kit.AbilityKit';
import { webview } from '@kit.ArkWeb';
import { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { GameBridge } from '../bridge/GameBridge';

const DOMAIN = 0x0718;
const TAG = 'Yueyun';
/** 虚拟域名：不会真的访问网络，所有请求都由 onInterceptRequest 从安装包里读取 */
const GAME_HOST = 'https://yueyun-mahjong.example.com/';
/** 正常几秒内就绪；超过这个时间还没好，多半是出了错 */
const READY_TIMEOUT = 30000;
const MIME: Record<string, string> = {
  'html': 'text/html',
  'js': 'text/javascript',
  'css': 'text/css',
  'json': 'application/json',
  'txt': 'text/plain',
  'png': 'image/png',
  'jpg': 'image/jpeg',
  'webp': 'image/webp',
  'svg': 'image/svg+xml',
  'mp3': 'audio/mpeg',
  'woff2': 'font/woff2',
  'glb': 'model/gltf-binary'
};

@Entry
@Component
struct Index {
  @State private ready: boolean = false;
  @StorageProp('foreground') @Watch('onForegroundChange') private foreground: boolean = true;
  private readonly controller: webview.WebviewController = new webview.WebviewController();
  private bridge?: GameBridge;
  private watchdog: number = -1;

  aboutToAppear(): void {
    this.watch();
    const context = this.getUIContext().getHostContext() as common.UIAbilityContext;
    this.bridge = new GameBridge(
      context,
      (event: string, payload: string) => this.postToGame(event, payload),
      () => this.reveal()
    );
  }

  aboutToDisappear(): void {
    clearTimeout(this.watchdog);
  }

  /** 收起启动画面 */
  private reveal(): void {
    clearTimeout(this.watchdog);
    this.getUIContext().animateTo({ duration: 600 }, () => {
      this.ready = true;
    });
  }

  /** 万一网页迟迟没有回应，也不要让人一直对着启动画面：收起它，露出网页自己的说明 */
  private watch(): void {
    clearTimeout(this.watchdog);
    this.watchdog = setTimeout(() => this.reveal(), READY_TIMEOUT);
  }

  /** 平板返回手势：交给游戏自己处理（关对话框，或问一句「要离开牌局吗？」） */
  onBackPress(): boolean {
    this.postToGame('back', '{}');
    return true;
  }

  private onForegroundChange(): void {
    this.postToGame(this.foreground ? 'resume' : 'pause', '{}');
  }

  private postToGame(event: string, payload: string): void {
    const script = `window.YueyunGame && window.YueyunGame.onNative(${JSON.stringify(event)}, ${payload});`;
    try {
      this.controller.runJavaScript(script).catch((err: BusinessError) => {
        hilog.warn(DOMAIN, TAG, 'post %{public}s failed: %{public}d', event, err.code);
      });
    } catch (err) {
      hilog.warn(DOMAIN, TAG, 'post %{public}s failed: %{public}d', event, (err as BusinessError).code);
    }
  }

  /** 把虚拟域名下的地址对应到安装包 rawfile/game/ 里的文件 */
  private serve(url: string): WebResourceResponse {
    let path = url.substring(GAME_HOST.length).split('?')[0].split('#')[0];
    if (path === '') {
      path = 'index.html';
    }
    const response = new WebResourceResponse();
    if (path.includes('..')) {
      response.setResponseCode(404);
      response.setReasonMessage('Not Found');
      response.setResponseIsReady(true);
      return response;
    }
    const ext = path.substring(path.lastIndexOf('.') + 1).toLowerCase();
    response.setResponseData($rawfile('game/' + path));
    response.setResponseMimeType(MIME[ext] ?? 'application/octet-stream');
    response.setResponseEncoding('utf-8');
    response.setResponseCode(200);
    response.setReasonMessage('OK');
    response.setResponseIsReady(true);
    return response;
  }

  build() {
    Stack() {
      Web({ src: GAME_HOST + 'index.html', controller: this.controller })
        .width('100%')
        .height('100%')
        .backgroundColor($r('app.color.start_window_background'))
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .javaScriptProxy({
          object: this.bridge!,
          name: 'YueyunNative',
          methodList: GameBridge.METHODS,
          controller: this.controller
        })
        // 进入就能播背景音乐，不必先点一下
        .mediaPlayGestureAccess(false)
        // 手指误触不会放大画面；系统字体放大也不会撑乱牌桌
        .zoomAccess(false)
        .textZoomRatio(100)
        .overScrollMode(OverScrollMode.NEVER)
        .copyOptions(CopyOptions.None)
        .geolocationAccess(false)
        .onContextMenuShow(() => true)
        .onInterceptRequest((event) => {
          const url = event.request.getRequestUrl();
          if (!url.startsWith(GAME_HOST)) {
            return null; // 天气接口等真实网络请求：返回空，照常走网络
          }
          return this.serve(url);
        })
        // 只允许停留在游戏页面，绝不跳去外部网页
        .onLoadIntercept((event) => !event.data.getRequestUrl().startsWith(GAME_HOST))
        .onRenderExited(() => {
          // 渲染进程被系统回收：重新打开，牌局会从自动存档继续
          hilog.warn(DOMAIN, TAG, 'render process exited, reload');
          this.ready = false;
          this.watch();
          this.controller.refresh();
        })

      if (!this.ready) {
        Column({ space: 28 }) {
          Image($r('app.media.start_icon'))
            .width(168)
            .height(168)
          Text($r('app.string.app_name'))
            .fontSize(56)
            .fontWeight(FontWeight.Bold)
            .fontColor($r('app.color.splash_text'))
          Row({ space: 16 }) {
            LoadingProgress()
              .width(44)
              .height(44)
              .color($r('app.color.splash_text'))
            Text($r('app.string.loading'))
              .fontSize(30)
              .fontColor($r('app.color.splash_text'))
          }
        }
        .width('100%')
        .height('100%')
        .justifyContent(FlexAlign.Center)
        .backgroundColor($r('app.color.start_window_background'))
        .transition(TransitionEffect.OPACITY)
      }
    }
    .width('100%')
    .height('100%')
    .expandSafeArea([SafeAreaType.SYSTEM], [SafeAreaEdge.TOP, SafeAreaEdge.BOTTOM])
  }
}
