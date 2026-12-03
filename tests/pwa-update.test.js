import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_VERSION,
  APP_CACHE,
  APP_VERSION_LABEL,
  UPDATE_CHECK_INTERVAL_MS,
  shouldShowUpdateBanner,
  latestVersionMessage,
  hasUnsavedEditors,
  confirmApplyUpdate,
  shouldReloadOnControllerChange,
  forceReloadConfirmMessage,
} from '../web/pwa-update.js';

describe('PWA 更新常數', () => {
  it('匯出正確的版本號、快取名稱、版本標籤與檢查間隔', () => {
    assert.equal(APP_VERSION, 'v1.0.0');
    assert.equal(APP_CACHE, 'fitness-v8');
    assert.equal(APP_VERSION_LABEL, 'v1.0.0（快取 fitness-v8）');
    assert.ok(APP_VERSION_LABEL.includes(APP_VERSION), 'APP_VERSION_LABEL 應包含 APP_VERSION');
    assert.ok(APP_VERSION_LABEL.includes(APP_CACHE), 'APP_VERSION_LABEL 應包含 APP_CACHE');
    assert.equal(UPDATE_CHECK_INTERVAL_MS, 5 * 60 * 1000);
  });
});

describe('shouldShowUpdateBanner', () => {
  it('涵蓋四種布林組合：僅 waiting 與 hasController 皆為 true 時回傳 true', () => {
    assert.equal(shouldShowUpdateBanner({ waiting: true, hasController: true }), true);
    assert.equal(shouldShowUpdateBanner({ waiting: true, hasController: false }), false);
    assert.equal(shouldShowUpdateBanner({ waiting: false, hasController: true }), false);
    assert.equal(shouldShowUpdateBanner({ waiting: false, hasController: false }), false);
  });
});

describe('latestVersionMessage', () => {
  it('預設與已帶 v 前綴的版號不會重複加 v', () => {
    assert.equal(latestVersionMessage(), '已是最新版 v1.0.0');
    assert.equal(latestVersionMessage('v1.0.0'), '已是最新版 v1.0.0');
  });

  it('不帶 v 前綴的版號字串會自動補上 v', () => {
    assert.equal(latestVersionMessage('1.0.0'), '已是最新版 v1.0.0');
    assert.equal(latestVersionMessage('2.3.4'), '已是最新版 v2.3.4');
  });
});

describe('hasUnsavedEditors', () => {
  it('modalOpen 與 sheetOpen 任一為真即回傳 true，皆為假才回傳 false', () => {
    assert.equal(hasUnsavedEditors({ modalOpen: false, sheetOpen: false }), false);
    assert.equal(hasUnsavedEditors({ modalOpen: true, sheetOpen: false }), true);
    assert.equal(hasUnsavedEditors({ modalOpen: false, sheetOpen: true }), true);
    assert.equal(hasUnsavedEditors({ modalOpen: true, sheetOpen: true }), true);
  });
});

describe('confirmApplyUpdate', () => {
  it('無未存檔編輯時直接回傳 true 且不呼叫 confirmFn', () => {
    let called = 0;
    const result = confirmApplyUpdate(false, () => {
      called += 1;
      return false;
    });
    assert.equal(result, true);
    assert.equal(called, 0);
  });

  it('有未存檔編輯時呼叫 confirmFn，使用者確認回傳 true、取消回傳 false', () => {
    const messages = [];
    const accepted = confirmApplyUpdate(true, (msg) => {
      messages.push(msg);
      return true;
    });
    assert.equal(accepted, true);

    const cancelled = confirmApplyUpdate(true, (msg) => {
      messages.push(msg);
      return false;
    });
    assert.equal(cancelled, false);

    assert.equal(messages.length, 2);
    assert.equal(
      messages[0],
      '目前有尚未存檔的編輯視窗，更新後未儲存的內容會消失。確定要更新嗎？'
    );
    assert.equal(messages[1], messages[0]);
  });
});

describe('shouldReloadOnControllerChange', () => {
  it('首次取得 controller 不重載、已在重載中不重載、已有舊 controller 且未重載時回傳 true', () => {
    // 第一次取得 controller（例如剛註冊）
    assert.equal(
      shouldReloadOnControllerChange({ hadController: false, alreadyReloading: false }),
      false
    );
    // 已在重新載入中，避免重複重載
    assert.equal(
      shouldReloadOnControllerChange({ hadController: true, alreadyReloading: true }),
      false
    );
    // 已有舊 controller 且尚未重載 → 應重新載入
    assert.equal(
      shouldReloadOnControllerChange({ hadController: true, alreadyReloading: false }),
      true
    );
  });
});

describe('forceReloadConfirmMessage', () => {
  it('回傳符合規格且包含「不會刪除」的確認訊息', () => {
    const msg = forceReloadConfirmMessage();
    assert.equal(
      msg,
      '將清除離線快取並重新載入以取得最新版。示範資料、設定與 Firebase 登入都不會刪除。確定嗎？'
    );
    assert.ok(msg.includes('不會刪除'), '確認訊息應包含「不會刪除」');
  });
});
