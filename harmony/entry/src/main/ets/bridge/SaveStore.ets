import { common } from '@kit.AbilityKit';
import { preferences } from '@kit.ArkData';
import { util } from '@kit.ArkTS';
import { asset } from '@kit.AssetStoreKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

const DOMAIN = 0x0718;
const TAG = 'Yueyun';
const PREFS = 'yueyun_save';
const KEY_SAVE = 'save';
const WALLET_ALIAS = 'yueyun_wallet_v1';
/** Asset Store 单条上限 1024 字节，留一点余量 */
const WALLET_LIMIT = 1000;

/**
 * 永久积分的两份存档：
 *   1. 首选项（preferences）：完整存档，包括牌局、账簿、设置；
 *   2. Asset Store（IS_PERSISTENT）：只放「银包」余额与局数，卸载重装之后也还在。
 */
export class SaveStore {
  /** 首选项打不开时为 null：网页那边还有一份 localStorage 存档，照样能玩 */
  private prefs: preferences.Preferences | null = null;
  private lastWallet: string = '';

  constructor(context: common.UIAbilityContext) {
    try {
      this.prefs = preferences.getPreferencesSync(context, { name: PREFS });
    } catch (err) {
      hilog.error(DOMAIN, TAG, 'open preferences failed: %{public}d', (err as BusinessError).code);
    }
  }

  loadSave(): string {
    try {
      const value = this.prefs?.getSync(KEY_SAVE, '');
      return typeof value === 'string' ? value : '';
    } catch (err) {
      hilog.error(DOMAIN, TAG, 'load failed: %{public}d', (err as BusinessError).code);
      return '';
    }
  }

  saveSave(json: string): void {
    this.write(json).catch((err: BusinessError) => {
      hilog.error(DOMAIN, TAG, 'save failed: %{public}d', err.code);
    });
  }

  private async write(json: string): Promise<void> {
    if (this.prefs === null) {
      return;
    }
    try {
      this.prefs.putSync(KEY_SAVE, json);
      await this.prefs.flush();
    } catch (err) {
      hilog.error(DOMAIN, TAG, 'flush failed: %{public}d', (err as BusinessError).code);
    }
  }

  loadWallet(): string {
    try {
      const query: asset.AssetMap = new Map();
      query.set(asset.Tag.ALIAS, this.encode(WALLET_ALIAS));
      query.set(asset.Tag.RETURN_TYPE, asset.ReturnType.ALL);
      const found = asset.querySync(query);
      if (found.length > 0) {
        const secret = found[0].get(asset.Tag.SECRET);
        if (secret instanceof Uint8Array) {
          return util.TextDecoder.create('utf-8').decodeToString(secret);
        }
      }
    } catch (err) {
      const code = (err as BusinessError).code;
      if (code !== asset.ErrorCode.NOT_FOUND) {
        hilog.warn(DOMAIN, TAG, 'wallet query failed: %{public}d', code);
      }
    }
    return '';
  }

  saveWallet(json: string): void {
    if (json === this.lastWallet) {
      return; // 牌局中会频繁存档，钱没变就不必再写
    }
    const secret = this.encode(json);
    if (secret.length > WALLET_LIMIT) {
      hilog.warn(DOMAIN, TAG, 'wallet too large: %{public}d', secret.length);
      return;
    }
    try {
      const attr: asset.AssetMap = new Map();
      attr.set(asset.Tag.SECRET, secret);
      attr.set(asset.Tag.ALIAS, this.encode(WALLET_ALIAS));
      attr.set(asset.Tag.ACCESSIBILITY, asset.Accessibility.DEVICE_FIRST_UNLOCKED);
      attr.set(asset.Tag.IS_PERSISTENT, true);
      attr.set(asset.Tag.CONFLICT_RESOLUTION, asset.ConflictResolution.OVERWRITE);
      asset.addSync(attr);
      this.lastWallet = json;
    } catch (err) {
      hilog.warn(DOMAIN, TAG, 'wallet save failed: %{public}d', (err as BusinessError).code);
    }
  }

  private encode(text: string): Uint8Array {
    return new util.TextEncoder().encodeInto(text);
  }
}
