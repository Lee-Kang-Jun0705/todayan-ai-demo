/**
 * 투데이안(NDSoft) 전용 AI 본문듣기 · 핵심요약 임베드 위젯 (v1.0)
 *
 * 보안 설계 원칙:
 * 1. API 키 없음: 브라우저는 사전에 생성된 정적 MP3 URL과 요약 JSON만 조회합니다.
 * 2. Shadow DOM 격리: 기존 언론사 CSS/JS와 충돌하지 않습니다.
 * 3. XSS 방지: 모든 텍스트는 innerHTML 대신 textContent로 렌더링합니다.
 *
 * 실제 투데이안 CMS 적용 방법 (기사 뷰 템플릿에 아래 1줄만 삽입):
 * <script src="https://widget.todayan-ai.example/todayan-ai-widget.js" data-api-base="https://api.todayan-ai.example" defer></script>
 */
(function () {
  if (window.__TODAYAN_AI_WIDGET_LOADED__) return;
  window.__TODAYAN_AI_WIDGET_LOADED__ = true;

  const currentScript = document.currentScript || document.querySelector('script[src*="todayan-ai-widget.js"]');
  const apiBase = currentScript?.getAttribute('data-api-base') || '';
  const staticAudioUrl = currentScript?.getAttribute('data-audio-url') || '';
  const staticMetaUrl = currentScript?.getAttribute('data-meta-url') || '';

  function getArticleId() {
    const params = new URLSearchParams(window.location.search);
    return params.get('idxno') || currentScript?.getAttribute('data-article-id') || '639491';
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  async function loadArticleData(articleId) {
    if (staticMetaUrl) {
      const res = await fetch(staticMetaUrl);
      if (!res.ok) throw new Error('메타데이터 로드 실패');
      const data = await res.json();
      if (staticAudioUrl) data.audio_url = staticAudioUrl;
      return data;
    }
    if (apiBase) {
      const res = await fetch(`${apiBase.replace(/\/$/, '')}/api/articles/${encodeURIComponent(articleId)}`);
      if (!res.ok) throw new Error('API 조회 실패');
      return await res.json();
    }
    throw new Error('data-api-base 또는 data-meta-url 속성이 필요합니다.');
  }

  function createSvg(pathD, size = 18) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const paths = Array.isArray(pathD) ? pathD : [pathD];
    for (const d of paths) {
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    }
    return svg;
  }

  function mountWidget(data) {
    // 투데이안 NDSoft 기사 헤더(.article-view-header) 바로 아래 또는 본문(.article-body) 상단에 자동 삽입
    const header = document.querySelector('header.article-view-header');
    const bodyWrap = document.querySelector('#article-view-content-div') || document.querySelector('.article-body');
    const anchor = header || bodyWrap;
    if (!anchor) return;

    const host = document.createElement('div');
    host.id = 'todayan-ai-widget-host';
    if (header) {
      header.appendChild(host);
    } else {
      bodyWrap.parentNode.insertBefore(host, bodyWrap);
    }

    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      :host {
        display: block;
        font-family: 'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', -apple-system, BlinkMacSystemFont, sans-serif;
        color: #111827;
        margin-top: 12px;
      }
      * { box-sizing: border-box; }
      .toolbar-wrap {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 10px 0 6px;
        border-top: 1px solid #e5e7eb;
        flex-wrap: wrap;
      }
      .left-badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12.5px;
        color: #6b7280;
        background: #f3f4f6;
        padding: 5px 11px;
        border-radius: 999px;
        font-weight: 500;
      }
      .left-badge .dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #2563eb;
      }
      .actions {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        margin-left: auto;
      }
      .action-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        border: 1px solid transparent;
        background: transparent;
        color: #1f2937;
        font-size: 14px;
        font-weight: 600;
        padding: 7px 12px;
        border-radius: 999px;
        cursor: pointer;
        transition: background 0.16s ease, color 0.16s ease, border-color 0.16s ease;
        line-height: 1;
      }
      .action-btn:hover {
        background: #f3f4f6;
      }
      .action-btn.active {
        background: #eff6ff;
        color: #1d4ed8;
        border-color: #bfdbfe;
      }
      .duration-pill {
        font-size: 13px;
        font-weight: 500;
        color: #6b7280;
        font-variant-numeric: tabular-nums;
      }
      .action-btn.active .duration-pill {
        color: #2563eb;
      }
      .sep {
        width: 1px;
        height: 14px;
        background: #d1d5db;
        margin: 0 4px;
      }
      .sparkle {
        color: #f97316;
        display: inline-flex;
      }
      /* AI 핵심요약 패널 */
      .summary-panel {
        display: none;
        margin-top: 10px;
        margin-bottom: 14px;
        padding: 18px 20px;
        background: linear-gradient(180deg, #f8fafc 0%, #ffffff 100%);
        border: 1px solid #dbeafe;
        border-radius: 12px;
        box-shadow: 0 4px 16px rgba(15, 23, 42, 0.05);
      }
      .summary-panel.open {
        display: block;
        animation: fadeIn 0.2s ease;
      }
      @keyframes fadeIn {
        from { opacity: 0; transform: translateY(-4px); }
        to { opacity: 1; transform: translateY(0); }
      }
      .summary-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 12px;
      }
      .summary-title {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 15px;
        font-weight: 700;
        color: #0f172a;
      }
      .summary-close {
        border: none;
        background: transparent;
        color: #64748b;
        cursor: pointer;
        font-size: 13px;
        padding: 4px 8px;
        border-radius: 6px;
      }
      .summary-close:hover { background: #f1f5f9; color: #0f172a; }
      .summary-list {
        margin: 0;
        padding-left: 18px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .summary-list li {
        font-size: 14.5px;
        line-height: 1.65;
        color: #1e293b;
      }
      .summary-foot {
        margin-top: 12px;
        padding-top: 10px;
        border-top: 1px dashed #e2e8f0;
        font-size: 12px;
        color: #64748b;
      }
      /* 하단 플로팅 오디오 플레이어 (매일경제 스타일) */
      .floating-player {
        position: fixed;
        left: 50%;
        bottom: 20px;
        transform: translateX(-50%) translateY(120px);
        width: min(680px, calc(100vw - 28px));
        background: rgba(17, 24, 39, 0.96);
        backdrop-filter: blur(12px);
        color: #f9fafb;
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 16px;
        padding: 14px 18px;
        box-shadow: 0 18px 42px rgba(0, 0, 0, 0.35);
        z-index: 999999;
        transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease;
        opacity: 0;
        pointer-events: none;
      }
      .floating-player.visible {
        transform: translateX(-50%) translateY(0);
        opacity: 1;
        pointer-events: auto;
      }
      .fp-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 10px;
      }
      .fp-title {
        font-size: 13px;
        font-weight: 600;
        color: #e5e7eb;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .fp-meta {
        font-size: 11.5px;
        color: #9ca3af;
        flex-shrink: 0;
      }
      .fp-controls {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      .fp-play-btn {
        width: 38px;
        height: 38px;
        border-radius: 50%;
        border: none;
        background: #2563eb;
        color: #ffffff;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        flex-shrink: 0;
        transition: background 0.15s ease, transform 0.1s ease;
      }
      .fp-play-btn:hover { background: #1d4ed8; }
      .fp-play-btn:active { transform: scale(0.95); }
      .fp-skip-btn {
        border: none;
        background: rgba(255, 255, 255, 0.08);
        color: #d1d5db;
        font-size: 11.5px;
        font-weight: 600;
        padding: 5px 8px;
        border-radius: 6px;
        cursor: pointer;
        flex-shrink: 0;
      }
      .fp-skip-btn:hover { background: rgba(255, 255, 255, 0.16); color: #fff; }
      .fp-progress-wrap {
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .fp-range {
        width: 100%;
        accent-color: #3b82f6;
        cursor: pointer;
        height: 4px;
      }
      .fp-times {
        display: flex;
        justify-content: space-between;
        font-size: 11.5px;
        color: #9ca3af;
        font-variant-numeric: tabular-nums;
      }
      .fp-speed-btn {
        border: 1px solid rgba(255, 255, 255, 0.22);
        background: transparent;
        color: #f3f4f6;
        font-size: 12px;
        font-weight: 700;
        padding: 5px 9px;
        border-radius: 999px;
        cursor: pointer;
        min-width: 48px;
        flex-shrink: 0;
      }
      .fp-speed-btn:hover { background: rgba(255, 255, 255, 0.12); }
      .fp-close-btn {
        border: none;
        background: transparent;
        color: #9ca3af;
        cursor: pointer;
        padding: 4px;
        display: inline-flex;
      }
      .fp-close-btn:hover { color: #ffffff; }
    `;
    shadow.appendChild(style);

    // Audio element (정적 MP3 재생 전용 — API 키 전혀 없음)
    const audio = new Audio(data.audio_url);
    audio.preload = 'metadata';

    // 1. 인라인 툴바 (매일경제 스타일: [🔊 본문듣기 · MM:SS] | [✨ 요약])
    const toolbar = document.createElement('div');
    toolbar.className = 'toolbar-wrap';

    const leftBadge = document.createElement('div');
    leftBadge.className = 'left-badge';
    const dot = document.createElement('span');
    dot.className = 'dot';
    const badgeTxt = document.createElement('span');
    badgeTxt.textContent = 'AI 오디오 · 핵심요약 지원 기사';
    leftBadge.append(dot, badgeTxt);

    const actions = document.createElement('div');
    actions.className = 'actions';

    const listenBtn = document.createElement('button');
    listenBtn.type = 'button';
    listenBtn.className = 'action-btn';
    const speakerIcon = createSvg(['M11 5L6 9H2v6h4l5 4V5z', 'M15.54 8.46a5 5 0 0 1 0 7.07', 'M19.07 4.93a10 10 0 0 1 0 14.14'], 17);
    const listenLabel = document.createElement('span');
    listenLabel.textContent = '본문듣기';
    const dotSep = document.createElement('span');
    dotSep.textContent = '·';
    dotSep.style.color = '#9ca3af';
    const durSpan = document.createElement('span');
    durSpan.className = 'duration-pill';
    durSpan.textContent = data.duration_label || '로딩중';
    listenBtn.append(speakerIcon, listenLabel, dotSep, durSpan);

    const sep = document.createElement('span');
    sep.className = 'sep';

    const summaryBtn = document.createElement('button');
    summaryBtn.type = 'button';
    summaryBtn.className = 'action-btn';
    const sparkleWrap = document.createElement('span');
    sparkleWrap.className = 'sparkle';
    sparkleWrap.appendChild(createSvg(['M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z'], 16));
    const summaryLabel = document.createElement('span');
    summaryLabel.textContent = '요약';
    summaryBtn.append(sparkleWrap, summaryLabel);

    actions.append(listenBtn, sep, summaryBtn);
    toolbar.append(leftBadge, actions);

    // 2. AI 핵심요약 패널
    const summaryPanel = document.createElement('section');
    summaryPanel.className = 'summary-panel';
    const sHead = document.createElement('div');
    sHead.className = 'summary-head';
    const sTitle = document.createElement('div');
    sTitle.className = 'summary-title';
    const sIcon = document.createElement('span');
    sIcon.className = 'sparkle';
    sIcon.appendChild(createSvg(['M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z'], 16));
    const sTitleTxt = document.createElement('span');
    sTitleTxt.textContent = 'AI 핵심요약';
    sTitle.append(sIcon, sTitleTxt);
    const sClose = document.createElement('button');
    sClose.type = 'button';
    sClose.className = 'summary-close';
    sClose.textContent = '닫기 ✕';
    sHead.append(sTitle, sClose);

    const sList = document.createElement('ul');
    sList.className = 'summary-list';
    for (const point of (data.summary || [])) {
      const li = document.createElement('li');
      li.textContent = point;
      sList.appendChild(li);
    }

    const sFoot = document.createElement('div');
    sFoot.className = 'summary-foot';
    sFoot.textContent = '※ AI가 투데이안 기사 본문을 바탕으로 자동 요약한 내용입니다. 정확한 맥락은 기사 원문을 참고해 주세요.';

    summaryPanel.append(sHead, sList, sFoot);

    // 3. 하단 플로팅 오디오 플레이어
    const player = document.createElement('div');
    player.className = 'floating-player';

    const fpTop = document.createElement('div');
    fpTop.className = 'fp-top';
    const fpTitle = document.createElement('div');
    fpTitle.className = 'fp-title';
    fpTitle.textContent = data.title || document.title;
    const fpMeta = document.createElement('div');
    fpMeta.className = 'fp-meta';
    fpMeta.textContent = data.voice_label || 'AI 아나운서';
    const fpClose = document.createElement('button');
    fpClose.type = 'button';
    fpClose.className = 'fp-close-btn';
    fpClose.title = '플레이어 닫기';
    fpClose.appendChild(createSvg(['M18 6L6 18', 'M6 6l12 12'], 16));
    fpTop.append(fpTitle, fpMeta, fpClose);

    const fpControls = document.createElement('div');
    fpControls.className = 'fp-controls';

    const fpPlay = document.createElement('button');
    fpPlay.type = 'button';
    fpPlay.className = 'fp-play-btn';
    fpPlay.title = '재생 / 일시정지';

    function setPlayIcon(isPlaying) {
      fpPlay.innerHTML = '';
      if (isPlaying) {
        fpPlay.appendChild(createSvg(['M6 4h4v16H6z', 'M14 4h4v16h-4z'], 16));
        listenBtn.classList.add('active');
        listenLabel.textContent = '듣는 중';
      } else {
        fpPlay.appendChild(createSvg(['M6 4l14 8-14 8V4z'], 16));
        listenBtn.classList.remove('active');
        listenLabel.textContent = '본문듣기';
      }
    }
    setPlayIcon(false);

    const back15 = document.createElement('button');
    back15.type = 'button';
    back15.className = 'fp-skip-btn';
    back15.textContent = '-15초';

    const fwd15 = document.createElement('button');
    fwd15.type = 'button';
    fwd15.className = 'fp-skip-btn';
    fwd15.textContent = '+15초';

    const progressWrap = document.createElement('div');
    progressWrap.className = 'fp-progress-wrap';
    const range = document.createElement('input');
    range.type = 'range';
    range.className = 'fp-range';
    range.min = '0';
    range.max = '100';
    range.value = '0';
    range.step = '0.1';

    const times = document.createElement('div');
    times.className = 'fp-times';
    const curTimeEl = document.createElement('span');
    curTimeEl.textContent = '0:00';
    const totTimeEl = document.createElement('span');
    totTimeEl.textContent = data.duration_label || '0:00';
    times.append(curTimeEl, totTimeEl);
    progressWrap.append(range, times);

    const speeds = [0.75, 1.0, 1.25, 1.5, 2.0];
    let speedIdx = 1;
    const speedBtn = document.createElement('button');
    speedBtn.type = 'button';
    speedBtn.className = 'fp-speed-btn';
    speedBtn.textContent = '1.0x';

    fpControls.append(fpPlay, back15, progressWrap, fwd15, speedBtn);
    player.append(fpTop, fpControls);

    shadow.append(toolbar, summaryPanel, player);

    // 이벤트 연결
    audio.addEventListener('loadedmetadata', () => {
      const label = formatTime(audio.duration);
      durSpan.textContent = label;
      totTimeEl.textContent = label;
    });

    audio.addEventListener('timeupdate', () => {
      curTimeEl.textContent = formatTime(audio.currentTime);
      if (audio.duration > 0) {
        range.value = String((audio.currentTime / audio.duration) * 100);
      }
    });

    audio.addEventListener('play', () => {
      setPlayIcon(true);
      player.classList.add('visible');
    });
    audio.addEventListener('pause', () => setPlayIcon(false));
    audio.addEventListener('ended', () => setPlayIcon(false));

    function togglePlay() {
      if (audio.paused) {
        audio.play().catch((err) => console.error('오디오 재생 실패:', err));
      } else {
        audio.pause();
      }
    }

    listenBtn.addEventListener('click', () => {
      player.classList.add('visible');
      togglePlay();
    });
    fpPlay.addEventListener('click', togglePlay);

    back15.addEventListener('click', () => {
      audio.currentTime = Math.max(0, audio.currentTime - 15);
    });
    fwd15.addEventListener('click', () => {
      if (audio.duration) audio.currentTime = Math.min(audio.duration, audio.currentTime + 15);
    });
    range.addEventListener('input', () => {
      if (audio.duration) audio.currentTime = (Number(range.value) / 100) * audio.duration;
    });
    speedBtn.addEventListener('click', () => {
      speedIdx = (speedIdx + 1) % speeds.length;
      audio.playbackRate = speeds[speedIdx];
      speedBtn.textContent = `${speeds[speedIdx].toFixed(speeds[speedIdx] % 1 === 0 ? 1 : 2).replace(/0$/, '')}x`;
    });
    fpClose.addEventListener('click', () => {
      audio.pause();
      player.classList.remove('visible');
    });

    summaryBtn.addEventListener('click', () => {
      const isOpen = summaryPanel.classList.toggle('open');
      summaryBtn.classList.toggle('active', isOpen);
    });
    sClose.addEventListener('click', () => {
      summaryPanel.classList.remove('open');
      summaryBtn.classList.remove('active');
    });
  }

  async function init() {
    try {
      const data = await loadArticleData(getArticleId());
      mountWidget(data);
    } catch (e) {
      console.warn('[Todayan AI Widget]', e.message);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
