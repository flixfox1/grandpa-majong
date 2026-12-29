import { abilityAccessCtrl, common, Permissions } from '@kit.AbilityKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { geoLocationManager } from '@kit.LocationKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

const DOMAIN = 0x0718;
const TAG = 'Yueyun';
const PERMISSION: Permissions = 'ohos.permission.APPROXIMATELY_LOCATION';

export interface CityFix {
  ok: boolean;
  /** denied：没有授权；off：系统定位关闭；failed：定位失败 */
  reason: string;
  lat: number;
  lon: number;
  city: string;
}

function failed(reason: string): CityFix {
  const fix: CityFix = { ok: false, reason: reason, lat: 0, lon: 0, city: '' };
  return fix;
}

/** 坐标只保留两位小数（约 1 公里），够查天气，又不暴露住址 */
function coarse(value: number): number {
  return Math.round(value * 100) / 100;
}

/** 取「大概位置 + 城市名」，只用于查询本地天气 */
export async function locateCity(context: common.UIAbilityContext): Promise<CityFix> {
  try {
    const grant = await abilityAccessCtrl.createAtManager().requestPermissionsFromUser(context, [PERMISSION]);
    if (grant.authResults[0] !== abilityAccessCtrl.GrantStatus.PERMISSION_GRANTED) {
      return failed('denied');
    }
    if (canIUse('SystemCapability.Location.Location.Core')) {
      if (!geoLocationManager.isLocationEnabled()) {
        return failed('off');
      }
      const request: geoLocationManager.SingleLocationRequest = {
        locatingPriority: geoLocationManager.LocatingPriority.PRIORITY_LOCATING_SPEED,
        locatingTimeoutMs: 15000
      };
      const location = await geoLocationManager.getCurrentLocation(request);
      const fix: CityFix = {
        ok: true,
        reason: '',
        lat: coarse(location.latitude),
        lon: coarse(location.longitude),
        city: await cityName(location.latitude, location.longitude)
      };
      return fix;
    }
    return failed('failed');
  } catch (err) {
    hilog.warn(DOMAIN, TAG, 'locate failed: %{public}d', (err as BusinessError).code);
    return failed('failed');
  }
}

async function cityName(latitude: number, longitude: number): Promise<string> {
  try {
    if (canIUse('SystemCapability.Location.Location.Geocoder')) {
      if (geoLocationManager.isGeocoderAvailable()) {
        const list = await geoLocationManager.getAddressesFromLocation({
          latitude: latitude,
          longitude: longitude,
          locale: 'zh',
          maxItems: 1
        });
        if (list.length > 0) {
          return list[0].locality ?? list[0].administrativeArea ?? '';
        }
      }
    }
    return '';
  } catch (err) {
    hilog.info(DOMAIN, TAG, 'geocode unavailable: %{public}d', (err as BusinessError).code);
    return '';
  }
}
