import { recordingStatus } from './DeveloperToolsState.js';
import { EXHIBITION_SESSIONS, readExhibitionSession, SESSION_ARCHIVE_DAY } from '../face/ExhibitionArchiveDay.js';
import { getArchiveDayStatus, getArchiveWriteState } from '../face/VisitorPhotoArchive.js';
import './developer-tools.css';

const dateLabel = day => day === 'ddp' ? 'DDP' : `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`;
const timeLabel = timestamp => new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
}).format(timestamp);


export class DeveloperTools {
  constructor({ getRuntime, onStartDay, onWorld, onAction, onFlush }) {
    Object.assign(this, { getRuntime, onStartDay, onWorld, onAction, onFlush });
    this.revealed = false; this.opened = false; this.busy = false; this.tab = 'recording';
    this.root = document.createElement('div'); this.root.className = 'developer-tools';
    this.root.innerHTML = `
      <button class="dev-hotcorner" aria-label="운영 도구 표시 (두 번 클릭)" title="" type="button"></button>
      <button class="dev-toggle" aria-controls="echo-dev-panel" aria-expanded="false" aria-label="DEV 운영 도구 열기" type="button" hidden>DEV</button>
      <aside id="echo-dev-panel" class="dev-panel" aria-label="ECHO 운영 도구" hidden>
        <header class="dev-header"><div><small>PROJECT ECHO · DEV</small><h2>운영 도구</h2></div><button type="button" data-close aria-label="운영 도구 패널 닫기">✕</button></header>
        <section class="dev-status" aria-label="전시 저장 상태"><strong data-status-title>저장 상태 확인 중…</strong><p data-status-detail></p><div class="dev-stat-grid"><span>촬영 원본 <b data-capture-count>—</b></span><span>월드 배치 <b data-world-count>—</b></span></div><small data-saved-time></small></section>
        <div class="dev-tabs" role="tablist" aria-label="운영 도구 메뉴">
          <button id="dev-tab-recording" type="button" role="tab" data-tab="recording" aria-controls="dev-recording" aria-selected="true">전시 기록</button>
          <button id="dev-tab-scene" type="button" role="tab" data-tab="scene" aria-controls="dev-scene" aria-selected="false">장면 조작</button>
          <button id="dev-tab-settings" type="button" role="tab" data-tab="settings" aria-controls="dev-settings" aria-selected="false">화면 설정</button>
        </div>
        <div class="dev-content">
          <section id="dev-recording" role="tabpanel" aria-labelledby="dev-tab-recording">
            <h3>전시 일차 시작</h3><p class="dev-hint">선택한 날짜에 사진과 월드 배치를 누적합니다.<br>시작 후에는 전시 첫 화면으로 돌아갑니다.</p>
            <div class="dev-days">${EXHIBITION_SESSIONS.map((day, index) => `<button type="button" data-day="${day}"><span>${day === 'ddp' ? 'DDP 전시 시작' : `${dateLabel(day)} 전시 기록 시작`}</span><small>${day === 'ddp' ? '사진·로그 별도 저장' : `${index + 1}일차`}</small></button>`).join('')}</div>
            <div class="dev-day-review" hidden><p data-day-review></p><div class="dev-button-grid"><button type="button" data-confirm-day>선택한 일차 시작</button><button type="button" data-cancel-day>취소</button></div></div>
            <div class="dev-button-grid dev-section"><button type="button" data-action="flush">지금 저장 확인</button><button type="button" data-action="restart">전시 시작 화면으로</button></div>
            <a class="dev-link" href="/manage-photos.html" target="echo-exhibition-desk" rel="noopener">일차별 기록 · ZIP 백업 관리 ↗</a>
            <p class="dev-hint">시작한 순간부터 선택한 날짜에 누적합니다. 재부팅 후에도 이어지며, 마감하거나 다음 일차를 시작할 때까지 유지됩니다. 사진은 이 브라우저·이 주소에 보관됩니다.</p>
          </section>
          <section id="dev-scene" role="tabpanel" aria-labelledby="dev-tab-scene" hidden>
            <h3>현재 장면 <span data-current-world></span></h3>
            <div class="dev-button-grid"><button type="button" data-action="capture">테스트 사진 촬영</button><button type="button" data-action="sound">소리 켜기</button><button type="button" data-action="orbit">현재 월드 전체 보기</button><button type="button" data-action="next">다음 월드로 이동</button></div>
            <p class="dev-hint" data-face-status></p>
            <h3 class="dev-section">월드 바로 이동</h3><div class="dev-worlds dev-button-grid">${[['nevada', '네바다'], ['hamina', '하미나'], ['lightcable', '태평양'], ['kobe', '고베'], ['southafrica', '남아프리카']].map(([id, label]) => `<button type="button" data-world="${id}" aria-pressed="false">${label}</button>`).join('')}</div>
            <h3 class="dev-section">오브제 확인</h3><label class="dev-label" for="dev-object">현재 월드의 오브제 선택</label><div class="dev-object-row"><select id="dev-object"></select><button type="button" data-action="object">선택한 오브제로</button></div>
            <button class="dev-full-button" type="button" data-action="focus">인물 얼굴 확인</button>
            <p class="dev-hint">테스트 촬영은 전시 기록에 저장되지 않습니다. 촬영한 얼굴은 월드를 바꿔도 유지됩니다.</p>
          </section>
          <section id="dev-settings" role="tabpanel" aria-labelledby="dev-tab-settings" hidden>
            <h3>화면과 자료 관리</h3><nav class="dev-settings-links"><a href="/filter-tool.html" target="echo-filter-studio" rel="noopener"><strong>화면 필터 ↗</strong><small>색감 · 밝기 · 화면 효과 조절</small></a><a href="/typography-tool.html" target="echo-typography-studio" rel="noopener"><strong>자막 크기·위치 ↗</strong><small>글자 크기 · 줄 간격 · 화면 배치</small></a><a href="/webcam-tool.html" target="echo-webcam-studio" rel="noopener"><strong>웹캠 구도 ↗</strong><small>확대 · 위치 · 얼굴 갸름하게 · 눈 크기</small></a><a href="/manage-photos.html" target="echo-exhibition-desk" rel="noopener"><strong>전시 기록 관리 ↗</strong><small>일차별 사진 · 월드 배치 · ZIP 백업</small></a></nav>
            <p class="dev-hint">필터·자막·웹캠 수정 후 ‘전시 적용’을 눌러 저장하세요. PC에 저장된 마지막 설정으로 다음 실행과 오프라인 전시가 열립니다.</p>
            <details class="dev-section"><summary>키보드 단축키 보기</summary><p class="dev-hint">개발 서버에서 사용 가능합니다.</p><dl><dt>1–5</dt><dd>월드 이동</dd><dt>O / J</dt><dd>전체 보기 / 다음 월드</dd><dt>D / M</dt><dd>데이터센터 / 돈 오브제</dd><dt>F / '</dt><dd>인물 얼굴 / 테스트 촬영</dd><dt>&#96; / Esc</dt><dd>패널 열기·닫기</dd></dl></details>
          </section>
        </div>
        <output class="dev-feedback" aria-live="polite"></output>
        <footer><span>도구 밖 두 번 클릭 → DEV 숨기기</span><button type="button" data-conceal>DEV 숨기기</button></footer>
      </aside>`;
    document.body.append(this.root);
    this.panel = this.root.querySelector('.dev-panel'); this.toggle = this.root.querySelector('.dev-toggle');
    this.hotcorner = this.root.querySelector('.dev-hotcorner');
    this.hotcorner.addEventListener('dblclick', event => { event.preventDefault(); this.reveal(); });
    this.hotcorner.addEventListener('keydown', event => { if (event.key === 'Enter') this.reveal(); });
    this.toggle.addEventListener('click', () => this.setOpen(!this.opened));
    this.root.querySelector('[data-close]').onclick = () => this.setOpen(false);
    this.root.querySelector('[data-conceal]').onclick = () => this.conceal();
    this.root.addEventListener('dblclick', event => event.stopPropagation());
    this.onOutsideDoubleClick = event => {
      if (!this.revealed || this.root.contains(event.target)) return;
      event.preventDefault(); event.stopImmediatePropagation(); this.conceal();
    };
    document.addEventListener('dblclick', this.onOutsideDoubleClick, true);
    this.root.querySelectorAll('[data-tab]').forEach(button => { button.onclick = () => this.selectTab(button.dataset.tab); });
    this.root.querySelectorAll('[data-world]').forEach(button => { button.onclick = () => this.run(() => onWorld(button.dataset.world), '월드를 이동하고 있습니다…'); });
    this.root.querySelectorAll('[data-action]').forEach(button => {
      button.onclick = () => this.run(() => button.dataset.action === 'flush' ? onFlush()
        : onAction(button.dataset.action, this.root.querySelector('#dev-object').value),
      button.dataset.action === 'flush' ? '열린 전시 화면의 저장을 확인하고 있습니다…' : '장면을 준비하고 있습니다…');
    });
    this.root.querySelectorAll('[data-day]').forEach(button => { button.onclick = () => {
      const session = readExhibitionSession();
      // Advancing an existing day seals the previous one; review the actual date first.
      this.pendingDay = button.dataset.day;
      this.root.querySelector('[data-day-review]').textContent = `${dateLabel(this.pendingDay)} 기록을 시작하고 전시 첫 화면으로 돌아갑니다. 기존 기록은 유지됩니다.${this.pendingDay === 'ddp' ? ' DDP는 기존 사진 없이 시작하며 사진·로그·이탈률을 별도로 기록합니다.' : ''}${session.activeDay !== 'rehearsal' ? ' 현재 일차는 보관 상태가 됩니다.' : ''}`;
      this.root.querySelector('[data-confirm-day]').textContent = `${dateLabel(this.pendingDay)} 기록 시작하기`;
      this.root.querySelector('.dev-day-review').hidden = false;
    }; });
    this.root.querySelector('[data-cancel-day]').onclick = () => { this.pendingDay = null; this.root.querySelector('.dev-day-review').hidden = true; };
    this.root.querySelector('[data-confirm-day]').onclick = () => this.run(() => onStartDay(this.pendingDay), '기존 기록을 저장하고 전시 일차를 시작합니다…');
    this.onArchiveChange = () => { if (this.opened) void this.refresh(); };
    window.addEventListener('echo:archive-status', this.onArchiveChange);
    window.addEventListener('storage', this.onArchiveChange);
    this.timer = setInterval(() => { if (this.opened) void this.refresh(); }, 2000);
  }
  reveal() { this.revealed = true; this.toggle.hidden = false; this.hotcorner.hidden = true; }
  conceal() { this.setOpen(false); this.revealed = false; this.toggle.hidden = true; this.hotcorner.hidden = false; }
  setOpen(open) {
    if (open) this.reveal();
    this.opened = open; this.panel.hidden = !open;
    this.toggle.setAttribute('aria-expanded', String(open));
    this.toggle.setAttribute('aria-label', `DEV 운영 도구 ${open ? '닫기' : '열기'}`);
    if (open) void this.refresh();
  }
  selectTab(tab) {
    this.tab = tab;
    this.root.querySelector('.dev-content').scrollTop = 0;
    for (const button of this.root.querySelectorAll('[data-tab]')) button.setAttribute('aria-selected', String(button.dataset.tab === tab));
    for (const panel of this.root.querySelectorAll('[role="tabpanel"]')) panel.hidden = panel.id !== `dev-${tab}`;
    void this.refresh();
  }
  async run(operation, message) {
    if (this.busy) return;
    this.busy = true; this.feedback(message); this.renderControls();
    try { await operation(); this.feedback('처리 완료'); }
    catch (error) { this.feedback(error.message, true); }
    finally { this.busy = false; await this.refresh(); }
  }
  feedback(message, error = false) {
    const output = this.root.querySelector('.dev-feedback'); output.textContent = message; output.dataset.error = String(error);
  }
  renderControls() {
    const runtime = this.getRuntime(), session = readExhibitionSession();
    this.panel.setAttribute('aria-busy', String(this.busy));
    this.root.querySelectorAll('[data-action], [data-world], [data-confirm-day]').forEach(button => { button.disabled = this.busy || !!runtime.transitioning; });
    for (const action of ['sound', 'orbit', 'next', 'focus']) this.root.querySelector(`[data-action="${action}"]`).disabled ||= !runtime.world;
    for (const action of ['orbit', 'focus']) this.root.querySelector(`[data-action="${action}"]`).disabled ||= runtime.world === 'lightcable';
    this.root.querySelector('[data-action="capture"]').disabled ||= !!runtime.captureActive;
    this.root.querySelectorAll('[data-day]').forEach(button => {
      const day = button.dataset.day, active = day === session.activeDay;
      const closed = session.lastStartedDay && day <= session.lastStartedDay && !active;
      button.disabled = this.busy || active || !!closed;
      button.dataset.active = String(active);
      button.querySelector('span').textContent = `${dateLabel(day)} ${day === 'ddp' ? (active ? '전시 기록 중' : closed ? '보관 완료' : '전시 시작') : active ? '전시 기록 중' : closed ? '보관 완료' : '전시 기록 시작'}`;
    });
    this.root.querySelector('[data-current-world]').textContent = runtime.worldLabel ?? '시작 화면';
    for (const button of this.root.querySelectorAll('[data-world]')) button.setAttribute('aria-pressed', String(button.dataset.world === runtime.world));
    this.root.querySelector('[data-face-status]').textContent = runtime.hasFace ? '촬영된 얼굴이 연결되어 있습니다.' : '촬영된 얼굴이 없습니다. 테스트 촬영으로 얼굴을 적용할 수 있습니다.';
    const select = this.root.querySelector('#dev-object');
    const signature = JSON.stringify((runtime.objects ?? []).map(object => [object.name, object.label]));
    if (select.dataset.signature !== signature) {
      select.replaceChildren();
      for (const object of runtime.objects ?? []) { const option = document.createElement('option'); option.value = object.name; option.textContent = object.label ?? object.name; select.append(option); }
      select.dataset.signature = signature;
    }
    select.disabled = this.busy || !select.options.length;
    this.root.querySelector('[data-action="object"]').disabled ||= !select.options.length;
  }
  async refresh() {
    this.renderControls();
    if (this.refreshing) return;
    this.refreshing = true;
    const session = readExhibitionSession(); let archive = null, error = null;
    try { archive = await getArchiveDayStatus(session.activeDay); }
    catch (failure) { error = failure.message; }
    finally { this.refreshing = false; }
    const writes = getArchiveWriteState(), runtime = this.getRuntime();
    const state = recordingStatus({ session, pinnedDay: SESSION_ARCHIVE_DAY, writes, archive,
      error: error || runtime.saveError?.message });
    this.root.querySelector('.dev-status').dataset.tone = state.tone;
    this.root.querySelector('[data-status-title]').textContent = state.title;
    this.root.querySelector('[data-status-detail]').textContent = state.detail;
    this.root.querySelector('[data-capture-count]').textContent = archive ? `${archive.captures}장` : '확인 불가';
    this.root.querySelector('[data-world-count]').textContent = archive ? `${archive.worlds}개` : '확인 불가';
    const savedAt = Math.max(archive?.lastSavedAt ?? 0, writes.lastSavedAt ?? 0);
    this.root.querySelector('[data-saved-time]').textContent = savedAt ? `마지막 기록 ${timeLabel(savedAt)} · 2초마다 상태 확인` : '아직 저장된 기록 없음 · 2초마다 상태 확인';
  }
  dispose() {
    clearInterval(this.timer); document.removeEventListener('dblclick', this.onOutsideDoubleClick, true);
    window.removeEventListener('echo:archive-status', this.onArchiveChange); window.removeEventListener('storage', this.onArchiveChange);
    this.root.remove();
  }
}
