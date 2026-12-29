import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { webview } from '@kit.ArkWeb';
import { window } from '@kit.ArkUI';
import { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

const DOMAIN = 0x0718;
const TAG = 'Yueyun';

/** 应用入口：全屏、横屏、不熄屏，其余交给 pages/Index */
export default class EntryAbility extends UIAbility {
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    AppStorage.setOrCreate('foreground', true);
    try {
      // 提前拉起网页内核，点开图标后更快看到牌桌
      webview.WebviewController.initializeWebEngine();
    } catch (err) {
      this.warn('initializeWebEngine', err as BusinessError);
    }
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    this.prepareWindow(windowStage);
    windowStage.loadContent('pages/Index', (err) => {
      if (err.code) {
        hilog.error(DOMAIN, TAG, 'loadContent failed: %{public}s', JSON.stringify(err));
      }
    });
  }

  onForeground(): void {
    AppStorage.setOrCreate('foreground', true);
  }

  onBackground(): void {
    // Index 监听这个值：切到后台立即停声音并存档
    AppStorage.setOrCreate('foreground', false);
  }

  /** 每一步各自容错：某台平板不支持其中一项，不影响其余几项 */
  private async prepareWindow(windowStage: window.WindowStage): Promise<void> {
    try {
      const win = windowStage.getMainWindowSync();
      await win.setWindowLayoutFullScreen(true);
      await win.setWindowSystemBarEnable([]);
    } catch (err) {
      this.warn('fullscreen', err as BusinessError);
    }
    try {
      await windowStage.getMainWindowSync().setPreferredOrientation(window.Orientation.AUTO_ROTATION_LANDSCAPE);
    } catch (err) {
      this.warn('landscape', err as BusinessError);
    }
    try {
      // 老人家想牌时间长，牌局中不要自动熄屏
      await windowStage.getMainWindowSync().setWindowKeepScreenOn(true);
    } catch (err) {
      this.warn('keepscreen', err as BusinessError);
    }
  }

  private warn(what: string, err: BusinessError): void {
    hilog.warn(DOMAIN, TAG, '%{public}s failed: %{public}d %{public}s', what, err.code, err.message);
  }
}
