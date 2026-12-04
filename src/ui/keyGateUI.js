import { cloudClient } from '../core/cloudClient.js';
import { CLOUD_CONFIG } from '../core/cloudConfig.js';

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export class KeyGateUI {
  constructor(rootEl) {
    this.rootEl = rootEl;
    this.loading = false;
    this.errorMsg = '';
    this.infoMsg = '';
    this.onUnlocked = null;
  }

  showChecking() {
    this.rootEl.classList.remove('hidden');
    this.rootEl.innerHTML = `
      <div class="key-gate-backdrop">
        <div class="menu-backdrop-art">
          <div class="vault-door-ring"></div>
          <div class="wasteland-horizon"></div>
        </div>
        <div class="key-gate-card">
          <div class="key-gate-badge-row">
            <span class="badge live">${escapeHtml(CLOUD_CONFIG.testLabel)}</span>
            <span class="badge">v${escapeHtml(CLOUD_CONFIG.appVersion)}</span>
          </div>
          <h1 class="key-gate-title">ASHVAULT</h1>
          <div class="key-gate-loading">กำลังตรวจสอบสิทธิ์การเข้าถึง (Session Verification)...</div>
        </div>
      </div>
    `;
  }

  show(onUnlocked, defaultName = '') {
    this.onUnlocked = onUnlocked;
    this.loading = false;
    this.rootEl.classList.remove('hidden');
    this._render(defaultName);
  }

  hide() {
    this.rootEl.classList.add('hidden');
    this.rootEl.innerHTML = '';
  }

  _render(prefillName = '', prefillKey = '') {
    this.rootEl.innerHTML = `
      <div class="key-gate-backdrop">
        <div class="menu-backdrop-art">
          <div class="vault-door-ring"></div>
          <div class="wasteland-horizon"></div>
        </div>

        <div class="key-gate-card">
          <div class="key-gate-badge-row">
            <span class="badge live">${escapeHtml(CLOUD_CONFIG.testLabel)}</span>
            <span class="badge risk">INVITE ONLY // 1 KEY = 1 PERSON</span>
          </div>

          <h1 class="key-gate-title">ASHVAULT</h1>
          <p class="key-gate-sub">
            เวอร์ชันทดสอบระบบ (Closed Beta) — เปิดให้เข้าเล่นเฉพาะ <strong>เจ้าของเกม</strong> และ <strong>Tester</strong> ที่มี Access Key เท่านั้น
          </p>

          <form id="key-gate-form" class="key-gate-form" autocomplete="off">
            <div class="key-field">
              <label class="form-label" for="kg-name">ชื่อผู้เล่น / Callsign (แสดงบน Leaderboard)</label>
              <input
                id="kg-name"
                class="text-input key-input"
                type="text"
                maxlength="24"
                placeholder="เช่น NOMAD-01, HUNTER-X"
                value="${escapeHtml(prefillName)}"
                ${this.loading ? 'disabled' : ''}
              />
            </div>

            <div class="key-field">
              <label class="form-label" for="kg-code">ACCESS KEY (ใช้ได้ 1 ครั้งต่อ 1 คน)</label>
              <input
                id="kg-code"
                class="text-input key-input key-code-input"
                type="text"
                maxlength="32"
                placeholder="ASH-T01-XXXX-XXXX"
                value="${escapeHtml(prefillKey)}"
                required
                ${this.loading ? 'disabled' : ''}
              />
            </div>

            ${
              this.errorMsg
                ? `<div class="key-alert error">${escapeHtml(this.errorMsg)}</div>`
                : ''
            }
            ${
              this.infoMsg
                ? `<div class="key-alert info">${escapeHtml(this.infoMsg)}</div>`
                : ''
            }

            <button type="submit" class="btn primary key-submit-btn" ${this.loading ? 'disabled' : ''}>
              ${this.loading ? '⏳ กำลังตรวจสอบ Key กับฐานข้อมูล...' : '🔓 ยืนยัน ACCESS KEY และเข้าสู่เกม'}
            </button>
          </form>

          <div class="key-gate-features">
            <div>🛡 <strong>Anti-Cheat DB:</strong> ยืนยัน Key & ตรวจจับความถูกต้องผ่านเซิร์ฟเวอร์</div>
            <div>🏆 <strong>Live Leaderboard:</strong> แข่งขันฆ่ามอนสเตอร์ธรรมดา / Miniboss / BossMap</div>
            <div>📊 <strong>Playtest Telemetry:</strong> เก็บระยะเวลาและพัฒนาการคร่าวๆ เพื่อพัฒนาเกมต่อ</div>
          </div>
        </div>
      </div>
    `;

    const form = this.rootEl.querySelector('#key-gate-form');
    const nameInput = this.rootEl.querySelector('#kg-name');
    const codeInput = this.rootEl.querySelector('#kg-code');

    if (codeInput) {
      codeInput.addEventListener('input', () => {
        const pos = codeInput.selectionStart;
        codeInput.value = codeInput.value.toUpperCase();
        try {
          codeInput.setSelectionRange(pos, pos);
        } catch {
          // ignore
        }
      });
      if (!prefillKey) codeInput.focus();
    }

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (this.loading) return;
      const nameVal = (nameInput?.value || '').trim() || 'NOMAD-01';
      const codeVal = (codeInput?.value || '').trim().toUpperCase();
      if (!codeVal) {
        this.errorMsg = 'กรุณากรอก Access Key';
        this._render(nameVal, codeVal);
        return;
      }

      this.loading = true;
      this.errorMsg = '';
      this.infoMsg = '';
      this._render(nameVal, codeVal);

      const res = await cloudClient.redeemKey(codeVal, nameVal);
      if (res.ok) {
        this.loading = false;
        this.hide();
        if (this.onUnlocked) this.onUnlocked(res.session, res.resumed);
      } else {
        this.loading = false;
        this.errorMsg = res.message || 'ไม่สามารถเข้าใช้งานได้ กรุณาตรวจสอบ Key';
        this._render(nameVal, codeVal);
      }
    });
  }
}
