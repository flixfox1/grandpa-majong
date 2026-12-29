import { common } from '@kit.AbilityKit';
import { deviceInfo, BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { vibrator } from '@kit.SensorServiceKit';
import { CityFix, locateCity } from './CityLocator';
import { SaveStore } from './SaveStore';

const DOMAIN = 0x0718;
const TAG = 'Yueyun';

interface NativeEnv {
  platform: string;
  api: number;
  os: string;
  version: string;
}

/**
 * 游戏网页通过 window.YueyunNative 调用的原生能力。
 * 所有方法都是同步返回；需要等待的结果（定位）用 post() 送回网页。
 */
export class GameBridge {
  /** javaScriptProxy 只开放这些方法 */
  static readonly METHODS: string[] = [
    'getEnv', 'ready', 'loadSave', 'saveSave', 'loadWallet', 'saveWallet', 'requestCity', 'vibrate', 'exitApp', 'log'
  ];
  private readonly context: common.UIAbilityContext;
  private readonly store: SaveStore;
  private readonly post: (event: string, payload: string) => void;
  private readonly onReady: () => void;

  constructor(context: common.UIAbilityContext, post: (event: string, payload: string) => void, onReady: () => void) {
    this.context = context;
    this.store = new SaveStore(context);
    this.post = post;
    this.onReady = onReady;
  }

  // 写成箭头函数：不论网页内核用什么方式调用，this 都指向这个对象

  readonly getEnv: () => string = () => {
    const env: NativeEnv = {
      platform: 'harmony',
      api: deviceInfo.sdkApiVersion,
      os: deviceInfo.osFullName,
      version: '1.0.0'
    };
    return JSON.stringify(env);
  };

  /** 网页已经画出第一帧，可以收起启动画面 */
  readonly ready: () => void = () => {
    this.onReady();
  };

  readonly loadSave: () => string = () => this.store.loadSave();

  readonly saveSave: (json: string) => void = (json: string) => {
    this.store.saveSave(json);
  };

  readonly loadWallet: () => string = () => this.store.loadWallet();

  readonly saveWallet: (json: string) => void = (json: string) => {
    this.store.saveWallet(json);
  };

  readonly requestCity: () => void = () => {
    locateCity(this.context).then((fix: CityFix) => {
      this.post('city', JSON.stringify(fix));
    });
  };

  readonly vibrate: (kind: string) => void = (kind: string) => {
    let effect: vibrator.HapticFeedback = vibrator.HapticFeedback.EFFECT_SOFT;
    if (kind === 'win') {
      if (deviceInfo.sdkApiVersion >= 18) {
        effect = vibrator.HapticFeedback.EFFECT_NOTICE_SUCCESS;
      } else {
        effect = vibrator.HapticFeedback.EFFECT_HARD;
      }
    } else if (kind === 'hard') {
      effect = vibrator.HapticFeedback.EFFECT_HARD;
    }
    try {
      vibrator.startVibration({ type: 'preset', effectId: effect, count: 1 }, { usage: 'touch' })
        .catch((err: BusinessError) => {
          hilog.debug(DOMAIN, TAG, 'no vibration: %{public}d', err.code);
        });
    } catch (err) {
      hilog.debug(DOMAIN, TAG, 'no vibration: %{public}d', (err as BusinessError).code);
    }
  };

  readonly exitApp: () => void = () => {
    this.context.terminateSelf().catch((err: BusinessError) => {
      hilog.warn(DOMAIN, TAG, 'exit failed: %{public}s', err.message);
    });
  };

  readonly log: (message: string) => void = (message: string) => {
    hilog.info(DOMAIN, TAG, '[web] %{public}s', message);
  };
}
