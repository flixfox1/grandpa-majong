import { BackupExtensionAbility, BundleVersion } from '@kit.CoreFileKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

/** 系统「备份与恢复 / 数据克隆」：换新平板时把积分带过去（范围见 backup_config.json） */
export default class EntryBackupAbility extends BackupExtensionAbility {
  async onBackup(): Promise<void> {
    hilog.info(0x0718, 'Yueyun', 'backup ok');
  }

  async onRestore(bundleVersion: BundleVersion): Promise<void> {
    hilog.info(0x0718, 'Yueyun', 'restore ok from %{public}s', bundleVersion.name);
  }
}
