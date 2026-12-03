/**
 * 健身記錄 PWA 更新檢查與版本常數純邏輯模組（不碰 DOM／localStorage／navigator）
 */

/** 目前應用程式版號 */
export const APP_VERSION = 'v1.0.0';

/** 目前 Service Worker 快取名稱 */
export const APP_CACHE = 'fitness-v8';

/** 設定頁顯示用的完整版本標籤 */
export const APP_VERSION_LABEL = `${APP_VERSION}（快取 ${APP_CACHE}）`;

/** 背景自動檢查更新間隔（5 分鐘） */
export const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000;

const UNSAVED_UPDATE_CONFIRM_MESSAGE =
  '目前有尚未存檔的編輯視窗，更新後未儲存的內容會消失。確定要更新嗎？';

const FORCE_RELOAD_CONFIRM_MESSAGE =
  '將清除離線快取並重新載入以取得最新版。示範資料、設定與 Firebase 登入都不會刪除。確定嗎？';

/**
 * 判斷是否顯示「有新版，點此更新」橫幅：
 * 必須同時存在等待接管的 worker 且頁面已有舊 controller 才顯示。
 * @param {{ waiting?: unknown, hasController?: unknown }} [state]
 * @returns {boolean}
 */
export function shouldShowUpdateBanner({ waiting, hasController } = {}) {
  return Boolean(waiting) && Boolean(hasController);
}

/**
 * 產生「已是最新版」提示訊息，避免重複加上 v 前綴。
 * @param {string} [version=APP_VERSION]
 * @returns {string}
 */
export function latestVersionMessage(version = APP_VERSION) {
  const raw = String(version ?? APP_VERSION).trim() || APP_VERSION;
  const normalized = /^v/i.test(raw) ? raw : `v${raw}`;
  return `已是最新版 ${normalized}`;
}

/**
 * 判斷目前是否有尚未存檔的編輯視窗（小視窗或全螢幕面板任一開啟即為真）。
 * @param {{ modalOpen?: unknown, sheetOpen?: unknown }} [state]
 * @returns {boolean}
 */
export function hasUnsavedEditors({ modalOpen, sheetOpen } = {}) {
  return Boolean(modalOpen) || Boolean(sheetOpen);
}

/**
 * 套用更新前的未存檔確認：無未存檔直接回傳 true；有未存檔則呼叫 confirmFn 詢問使用者。
 * @param {boolean} hasUnsaved
 * @param {(message: string) => boolean} [confirmFn]
 * @returns {boolean}
 */
export function confirmApplyUpdate(hasUnsaved, confirmFn) {
  if (!hasUnsaved) return true;
  if (typeof confirmFn !== 'function') return false;
  return Boolean(confirmFn(UNSAVED_UPDATE_CONFIRM_MESSAGE));
}

/**
 * 判斷 controllerchange 事件觸發時是否應該重新載入頁面：
 * 首次取得 controller 或已在重新載入中時不重載，其餘情況回傳 true。
 * @param {{ hadController?: unknown, alreadyReloading?: unknown }} [state]
 * @returns {boolean}
 */
export function shouldReloadOnControllerChange({ hadController, alreadyReloading } = {}) {
  return Boolean(hadController) && !Boolean(alreadyReloading);
}

/**
 * 取得「強制重新載入」按鈕的確認對話框文字。
 * @returns {string}
 */
export function forceReloadConfirmMessage() {
  return FORCE_RELOAD_CONFIRM_MESSAGE;
}
