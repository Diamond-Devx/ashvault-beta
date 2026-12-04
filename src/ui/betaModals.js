import { cloudClient, formatDurationShort } from '../core/cloudClient.js';

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function formatTimeAgo(iso) {
  if (!iso) return '-';
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (Number.isNaN(diffSec)) return '-';
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function generateRandomKeyCode() {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const seg = (n) => {
    let s = '';
    for (let i = 0; i < n; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  };
  return `ASH-T${Math.floor(11 + Math.random() * 88)}-${seg(4)}-${seg(4)}`;
}

/**
 * Renders the Monster Hunter Leaderboard Modal (Normal / Miniboss / BossMap / Total).
 */
export function showLeaderboardModal(modalUI, onClose) {
  modalUI.open('leaderboard');
  modalUI.container.className = 'modal-box beta-modal-wide';

  let sortBy = 'total_kills'; // 'total_kills' | 'kills_normal' | 'kills_miniboss' | 'kills_boss'
  let entries = [];
  let loading = true;
  let errorMsg = '';

  const render = () => {
    const sorted = [...entries].sort((a, b) => {
      const diff = (Number(b[sortBy]) || 0) - (Number(a[sortBy]) || 0);
      if (diff !== 0) return diff;
      return (Number(b.total_kills) || 0) - (Number(a.total_kills) || 0);
    });

    const myName = cloudClient.session?.player_name || '';
    const myStats = cloudClient.session?.stats || {};

    const rowsHtml = loading
      ? `<tr><td colspan="8" style="text-align:center; padding:26px; color:var(--muted);">⏳ กำลังโหลดกระดานผู้นำ...</td></tr>`
      : errorMsg
      ? `<tr><td colspan="8" style="text-align:center; padding:24px; color:var(--crimson);">${escapeHtml(errorMsg)}</td></tr>`
      : sorted.length === 0
      ? `<tr><td colspan="8" style="text-align:center; padding:24px; color:var(--muted);">ยังไม่มีข้อมูลการล่ามอนสเตอร์ — ออกลุยเพื่อขึ้นเป็นอันดับ 1!</td></tr>`
      : sorted
          .map((row, idx) => {
            const rank = idx + 1;
            const rankBadge =
              rank === 1
                ? `<span class="lb-rank gold">#1</span>`
                : rank === 2
                ? `<span class="lb-rank silver">#2</span>`
                : rank === 3
                ? `<span class="lb-rank bronze">#3</span>`
                : `<span class="lb-rank">#${rank}</span>`;
            const isMe = myName && row.player_name === myName && row.role === cloudClient.session?.role;
            const roleTag =
              row.role === 'owner'
                ? `<span class="badge live" style="font-size:9px; padding:1px 5px;">OWNER</span>`
                : `<span class="badge" style="font-size:9px; padding:1px 5px;">TESTER</span>`;

            return `
              <tr class="${isMe ? 'lb-row-me' : ''}">
                <td>${rankBadge}</td>
                <td>
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <strong style="color:${isMe ? 'var(--amber)' : 'var(--text)'};">${escapeHtml(row.player_name)}</strong>
                    ${roleTag}
                    ${isMe ? `<span class="lb-you-pill">YOU</span>` : ''}
                  </div>
                </td>
                <td class="num-col ${sortBy === 'kills_normal' ? 'col-hi' : ''}">${Number(row.kills_normal || 0).toLocaleString()}</td>
                <td class="num-col ${sortBy === 'kills_miniboss' ? 'col-hi' : ''}" style="color:var(--amber);">${Number(row.kills_miniboss || 0).toLocaleString()}</td>
                <td class="num-col ${sortBy === 'kills_boss' ? 'col-hi' : ''}" style="color:var(--crimson);">${Number(row.kills_boss || 0).toLocaleString()}</td>
                <td class="num-col ${sortBy === 'total_kills' ? 'col-hi' : ''}" style="color:var(--cyan); font-weight:bold;">${Number(row.total_kills || 0).toLocaleString()}</td>
                <td class="num-col muted">${formatDurationShort(row.play_seconds)}</td>
                <td class="num-col muted">${Number(row.max_atk || 0)}</td>
              </tr>
            `;
          })
          .join('');

    modalUI.container.innerHTML = `
      <div class="modal-header">
        <div>
          <h2 style="color:var(--amber); margin:0;">🏆 WASTELAND LEADERBOARD — กระดานผู้นำนักล่ามอนสเตอร์</h2>
          <div class="muted" style="font-size:11px; margin-top:3px;">จัดอันดับผู้เล่นที่สังหารมอนสเตอร์มากที่สุด (ยืนยันสถิติผ่านเซิร์ฟเวอร์ Anti-Cheat)</div>
        </div>
        <button class="btn small" id="btn-lb-refresh">↻ รีเฟรช</button>
      </div>

      <div class="modal-body">
        <div class="lb-my-strip">
          <span>ผู้เล่นปัจจุบัน: <strong style="color:var(--amber);">${escapeHtml(myName || '-')}</strong></span>
          <span>มอนสเตอร์ธรรมดา: <strong>${Number(myStats.kills_normal || 0).toLocaleString()}</strong></span>
          <span>Miniboss: <strong style="color:var(--amber);">${Number(myStats.kills_miniboss || 0).toLocaleString()}</strong></span>
          <span>BossMap: <strong style="color:var(--crimson);">${Number(myStats.kills_boss || 0).toLocaleString()}</strong></span>
          <span>เวลาเล่น: <strong style="color:var(--cyan);">${formatDurationShort(myStats.play_seconds || 0)}</strong></span>
        </div>

        <div class="lb-sort-tabs">
          <button class="btn small ${sortBy === 'total_kills' ? 'primary' : ''}" data-lb-sort="total_kills">🏆 รวมทั้งหมด</button>
          <button class="btn small ${sortBy === 'kills_normal' ? 'primary' : ''}" data-lb-sort="kills_normal">💀 มอนสเตอร์ธรรมดา</button>
          <button class="btn small ${sortBy === 'kills_miniboss' ? 'primary' : ''}" data-lb-sort="kills_miniboss">🔥 Miniboss</button>
          <button class="btn small ${sortBy === 'kills_boss' ? 'primary' : ''}" data-lb-sort="kills_boss">👑 BossMap</button>
        </div>

        <div class="beta-table-wrap">
          <table class="beta-table">
            <thead>
              <tr>
                <th style="width:58px;">อันดับ</th>
                <th>ผู้รอดชีวิต</th>
                <th class="num-col">มอนสเตอร์ธรรมดา</th>
                <th class="num-col">Miniboss</th>
                <th class="num-col">BossMap</th>
                <th class="num-col">รวมทั้งหมด</th>
                <th class="num-col">เวลาเล่น</th>
                <th class="num-col">ATK สูงสุด</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>

      <div class="modal-footer">
        <span class="muted" style="font-size:11px; margin-right:auto;">สถิติจะอัปเดตอัตโนมัติทุก 30 วินาที และทันทีที่จบการลงรอบ (Extract / เสียชีวิต)</span>
        <button class="btn primary" id="btn-lb-close">ปิดหน้าต่าง [Esc]</button>
      </div>
    `;

    modalUI.container.querySelectorAll('[data-lb-sort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sortBy = btn.dataset.lbSort;
        render();
      });
    });

    modalUI.container.querySelector('#btn-lb-refresh')?.addEventListener('click', () => {
      loadData();
    });

    modalUI.container.querySelector('#btn-lb-close')?.addEventListener('click', () => {
      modalUI.close();
      if (onClose) onClose();
    });
  };

  const loadData = async () => {
    loading = true;
    errorMsg = '';
    render();
    try {
      await cloudClient.flushProgress();
      entries = await cloudClient.fetchLeaderboard();
      loading = false;
      render();
    } catch (err) {
      loading = false;
      errorMsg = `โหลดข้อมูลไม่สำเร็จ: ${err.message}`;
      render();
    }
  };

  loadData();
}

/**
 * Renders the Owner Telemetry & Key Management Dashboard (Owner Key Only).
 */
export function showOwnerDashboardModal(modalUI, onClose) {
  if (!cloudClient.isOwner()) return;
  modalUI.open('owner');
  modalUI.container.className = 'modal-box beta-modal-wide';

  let activeTab = 'telemetry'; // 'telemetry' | 'keys'
  let entries = [];
  let loading = true;
  let notice = '';

  const render = () => {
    const usedKeys = entries.filter((e) => e.redeemed_at).length;
    const totalSec = entries.reduce((acc, e) => acc + (Number(e.play_seconds) || 0), 0);
    const totalKills = entries.reduce(
      (acc, e) => acc + (Number(e.kills_normal) || 0) + (Number(e.kills_miniboss) || 0) + (Number(e.kills_boss) || 0),
      0
    );
    const totalRuns = entries.reduce((acc, e) => acc + (Number(e.runs_total) || 0), 0);
    const totalExtracted = entries.reduce((acc, e) => acc + (Number(e.runs_extracted) || 0), 0);
    const extractPct = totalRuns > 0 ? Math.round((totalExtracted / totalRuns) * 100) : 0;

    let bodyContent = '';
    if (loading) {
      bodyContent = `<div style="text-align:center; padding:32px; color:var(--muted);">⏳ กำลังดึงข้อมูลผู้เล่นและ Keys จากฐานข้อมูล...</div>`;
    } else if (activeTab === 'telemetry') {
      const played = entries.filter((e) => e.redeemed_at);
      const rows =
        played.length === 0
          ? `<tr><td colspan="8" style="text-align:center; padding:22px; color:var(--muted);">ยังไม่มีผู้เล่นที่เข้าทดสอบ</td></tr>`
          : played
              .sort((a, b) => (Number(b.play_seconds) || 0) - (Number(a.play_seconds) || 0))
              .map((e) => {
                const runRate = e.runs_total > 0 ? Math.round((e.runs_extracted / e.runs_total) * 100) : 0;
                return `
                  <tr>
                    <td>
                      <strong style="color:${e.role === 'owner' ? 'var(--amber)' : 'var(--text)'};">${escapeHtml(e.player_name)}</strong>
                      <div class="muted" style="font-size:10px;">${escapeHtml(e.label)} · ${escapeHtml(e.code)}</div>
                    </td>
                    <td class="num-col">
                      <strong style="color:var(--cyan);">${formatDurationShort(e.play_seconds)}</strong>
                      <div class="muted" style="font-size:10px;">ล่าสุด ${formatTimeAgo(e.last_seen_at)}</div>
                    </td>
                    <td class="num-col">
                      <strong>${e.runs_total}</strong>
                      <div class="muted" style="font-size:10px;">รอด ${e.runs_extracted} / ตาย ${e.runs_died} (${runRate}%)</div>
                    </td>
                    <td class="num-col">
                      <span>${e.kills_normal}</span> / <span style="color:var(--amber);">${e.kills_miniboss}</span> / <span style="color:var(--crimson);">${e.kills_boss}</span>
                    </td>
                    <td><span class="badge">${escapeHtml(String(e.best_zone || '-').toUpperCase())}</span></td>
                    <td class="num-col">ATK <strong>${e.max_atk}</strong> · HP <strong>${e.max_hp}</strong></td>
                    <td class="num-col">สกิล ${e.skills_count} · รีลิก ${e.relics_count} · ฐาน Lv.${e.upgrades_level}</td>
                    <td class="num-col" style="color:var(--green);">฿ ${Number(e.banknotes || 0).toLocaleString()}</td>
                  </tr>
                `;
              })
              .join('');

      bodyContent = `
        <div class="beta-table-wrap">
          <table class="beta-table">
            <thead>
              <tr>
                <th>ผู้เล่น / Key</th>
                <th class="num-col">เวลาเล่น</th>
                <th class="num-col">รอบการเล่น</th>
                <th class="num-col">ฆ่า (ธรรมดา/Mini/Boss)</th>
                <th>โซนล่าสุด</th>
                <th class="num-col">พลังตัวละคร</th>
                <th class="num-col">การเติบโต (Growth)</th>
                <th class="num-col">เงิน (฿)</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
    } else {
      const keyRows = entries
        .map((e) => {
          const statusBadge = !e.is_active
            ? `<span class="badge risk">ระงับใช้งาน</span>`
            : e.redeemed_at
            ? `<span class="badge live">ใช้แล้ว (${escapeHtml(e.player_name)})</span>`
            : `<span class="badge">ว่าง (ยังไม่ใช้)</span>`;

          return `
            <tr>
              <td><code class="key-mono">${escapeHtml(e.code)}</code></td>
              <td>${escapeHtml(e.label)} ${e.role === 'owner' ? '<span class="badge live">OWNER</span>' : ''}</td>
              <td>${statusBadge}</td>
              <td class="muted" style="font-size:11px;">${e.redeemed_at ? formatTimeAgo(e.redeemed_at) : '-'}</td>
              <td style="text-align:right; white-space:nowrap;">
                <button class="btn small" data-copy-key="${escapeHtml(e.code)}">คัดลอก</button>
                ${
                  e.role !== 'owner'
                    ? `<button class="btn small" data-reset-key="${escapeHtml(e.code)}">รีเซ็ตใช้ใหม่</button>
                       <button class="btn small ${e.is_active ? 'danger' : 'success'}" data-toggle-key="${escapeHtml(e.code)}">${e.is_active ? 'ระงับ' : 'เปิดใช้'}</button>`
                    : ''
                }
              </td>
            </tr>
          `;
        })
        .join('');

      bodyContent = `
        <div class="owner-add-key-bar">
          <input id="owner-new-key-code" class="text-input" style="max-width:220px;" value="${generateRandomKeyCode()}" placeholder="ASH-T11-XXXX-XXXX" />
          <input id="owner-new-key-label" class="text-input" style="max-width:180px;" placeholder="ชื่อป้ายกำกับ เช่น Tester 11" value="Tester ${entries.length}" />
          <button class="btn success small" id="btn-owner-add-key">+ เพิ่ม Key ใหม่เข้า Database</button>
        </div>
        <div class="beta-table-wrap">
          <table class="beta-table">
            <thead>
              <tr>
                <th>Access Key</th>
                <th>ป้ายกำกับ</th>
                <th>สถานะ (1 ครั้ง/คน)</th>
                <th>เริ่มใช้เมื่อ</th>
                <th style="text-align:right;">จัดการ</th>
              </tr>
            </thead>
            <tbody>${keyRows}</tbody>
          </table>
        </div>
      `;
    }

    modalUI.container.innerHTML = `
      <div class="modal-header">
        <div>
          <h2 style="color:var(--cyan); margin:0;">📊 OWNER ANALYTICS & ACCESS KEYS</h2>
          <div class="muted" style="font-size:11px; margin-top:3px;">ดูเวลาการเล่น การเติบโตของ Tester และจัดการ Access Keys ผ่านฐานข้อมูลโดยตรง</div>
        </div>
        <button class="btn small" id="btn-owner-refresh">↻ รีเฟรช</button>
      </div>

      <div class="modal-body">
        <div class="owner-kpi-grid">
          <div class="hud-panel">
            <div class="muted" style="font-size:10px;">KEYS USED</div>
            <strong style="font-size:18px; color:var(--amber);">${usedKeys} / ${entries.length}</strong>
          </div>
          <div class="hud-panel">
            <div class="muted" style="font-size:10px;">TOTAL PLAYTIME</div>
            <strong style="font-size:18px; color:var(--cyan);">${formatDurationShort(totalSec)}</strong>
          </div>
          <div class="hud-panel">
            <div class="muted" style="font-size:10px;">TOTAL MONSTERS SLAIN</div>
            <strong style="font-size:18px; color:var(--crimson);">${totalKills.toLocaleString()}</strong>
          </div>
          <div class="hud-panel">
            <div class="muted" style="font-size:10px;">RUNS / EXTRACTION RATE</div>
            <strong style="font-size:18px; color:var(--green);">${totalRuns} (${extractPct}%)</strong>
          </div>
        </div>

        ${notice ? `<div class="key-alert info" style="margin-bottom:10px;">${escapeHtml(notice)}</div>` : ''}

        <div class="lb-sort-tabs">
          <button class="btn small ${activeTab === 'telemetry' ? 'primary' : ''}" data-owner-tab="telemetry">📈 ข้อมูลผู้เล่น & การเติบโต</button>
          <button class="btn small ${activeTab === 'keys' ? 'primary' : ''}" data-owner-tab="keys">🔑 จัดการ Access Keys (${entries.length})</button>
        </div>

        ${bodyContent}
      </div>

      <div class="modal-footer">
        <span class="muted" style="font-size:11px; margin-right:auto;">เฉพาะผู้ที่ล็อกอินด้วย Owner Key เท่านั้นที่มองเห็นหน้านี้</span>
        <button class="btn primary" id="btn-owner-close">ปิดหน้าต่าง [Esc]</button>
      </div>
    `;

    modalUI.container.querySelectorAll('[data-owner-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.ownerTab;
        notice = '';
        render();
      });
    });

    modalUI.container.querySelector('#btn-owner-refresh')?.addEventListener('click', () => loadData());
    modalUI.container.querySelector('#btn-owner-close')?.addEventListener('click', () => {
      modalUI.close();
      if (onClose) onClose();
    });

    modalUI.container.querySelectorAll('[data-copy-key]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const code = btn.dataset.copyKey;
        try {
          await navigator.clipboard.writeText(code);
          notice = `คัดลอก Key: ${code} แล้ว`;
        } catch {
          notice = `Key: ${code}`;
        }
        render();
      });
    });

    modalUI.container.querySelectorAll('[data-reset-key]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const code = btn.dataset.resetKey;
        if (!window.confirm(`รีเซ็ต Key ${code} เพื่อให้คนอื่นนำไปใช้ใหม่ใช่หรือไม่?`)) return;
        await cloudClient.ownerManageKey('reset', code);
        notice = `รีเซ็ต Key ${code} เป็นสถานะว่างเรียบร้อยแล้ว`;
        await loadData();
      });
    });

    modalUI.container.querySelectorAll('[data-toggle-key]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const code = btn.dataset.toggleKey;
        await cloudClient.ownerManageKey('toggle', code);
        notice = `อัปเดตสถานะ Key ${code} เรียบร้อยแล้ว`;
        await loadData();
      });
    });

    modalUI.container.querySelector('#btn-owner-add-key')?.addEventListener('click', async () => {
      const code = (modalUI.container.querySelector('#owner-new-key-code')?.value || '').trim().toUpperCase();
      const label = (modalUI.container.querySelector('#owner-new-key-label')?.value || '').trim() || 'Tester';
      if (code.length < 6) {
        notice = 'Key ต้องมีความยาวอย่างน้อย 6 ตัวอักษร';
        render();
        return;
      }
      await cloudClient.ownerManageKey('add', code, label);
      notice = `เพิ่ม Key ใหม่ ${code} (${label}) เข้าฐานข้อมูลแล้ว`;
      await loadData();
    });
  };

  const loadData = async () => {
    loading = true;
    render();
    const res = await cloudClient.fetchOwnerDashboard();
    loading = false;
    if (res && res.ok) {
      entries = res.entries || [];
    } else {
      notice = 'ไม่สามารถโหลดข้อมูล Owner Dashboard ได้';
    }
    render();
  };

  loadData();
}
