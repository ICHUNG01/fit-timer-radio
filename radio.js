/* =====================================================
   iPhone / Safari Audio Session
===================================================== */

function setupAudioSession() {
  try {
    if ('audioSession' in navigator) {
      navigator.audioSession.type = 'playback';
    }
  } catch (err) {
    console.warn('Audio Session 設定失敗：', err);
  }
}

setupAudioSession();

/* =====================================================
   電台清單
===================================================== */

const STATIONS = [
  {
    name: 'ICRT FM100',
    desc: '英文新聞與流行音樂',
    url: 'https://stream.rcs.revma.com/nkdfurztxp3vv'
  },
  {
    name: '中廣新聞網',
    desc: '新聞與時事',
    url: 'https://stream.rcs.revma.com/78fm9wyy2tzuv'
  },
  {
    name: '中廣流行網',
    desc: 'I like radio · 流行與談話',
    url: 'https://stream.rcs.revma.com/aw9uqyxy2tzuv'
  },
  {
    name: '中廣音樂網',
    desc: 'i Radio · 流行音樂',
    url: 'https://stream.rcs.revma.com/ndk05tyy2tzuv'
  },
  {
    name: '警廣全國交通網',
    desc: '交通路況與治安資訊',
    url: 'https://stream.pbs.gov.tw/live/PBS/playlist.m3u8'
  },
  {
    name: '警廣臺中分臺',
    desc: '臺中地區廣播',
    url: 'https://stream.pbs.gov.tw/live/TCS/playlist.m3u8'
  },
  {
    name: 'Hit FM',
    desc: '使用官方網站線上播放',
    url: null,
    website: 'https://www.hitfm.com.tw/mobile/onair.php'
  }
];

/* =====================================================
   HTML 元件與狀態
===================================================== */

const audio = document.getElementById('radio-audio');
const toggle = document.getElementById('radio-toggle');
const stop = document.getElementById('radio-stop');
const status = document.getElementById('radio-status');
const title = document.getElementById('radio-title');
const desc = document.getElementById('radio-desc');
const select = document.getElementById('station-select');
const link = document.getElementById('radio-link');

let currentIndex = 0;
let radioWanted = false;
let recoveringRadio = false;
let playbackVersion = 0;
let recoveryTimer = null;

let timerAudioContext = null;
let timerCueBuffer = null;
let timerCuePlaying = false;
let wakeLock = null;
let wakePending = false;
let wakeWanted = false;

/* =====================================================
   電台介面
===================================================== */

function currentStation() {
  return STATIONS[currentIndex];
}

function setStatus(message) {
  status.textContent = message;
}

function populateSelect() {
  select.innerHTML = '';

  STATIONS.forEach((station, idx) => {
    const option = document.createElement('option');
    option.value = String(idx);
    option.textContent = station.name;
    select.appendChild(option);
  });
}

function updateStationUI() {
  const station = currentStation();

  title.textContent = station.name;
  desc.textContent = station.desc;
  select.value = String(currentIndex);

  if (station.website) {
    link.href = station.website;
    link.style.display = 'inline-block';
  } else {
    link.style.display = 'none';
  }

  toggle.textContent = radioWanted
    ? '❚❚ 暫停電台'
    : '▶ 播放電台';
}

/* =====================================================
   播放與停止
===================================================== */

function cancelRecovery() {
  if (recoveryTimer !== null) {
    clearTimeout(recoveryTimer);
    recoveryTimer = null;
  }
}

function stopPlayback(message = '已停止') {
  radioWanted = false;
  playbackVersion++;
  cancelRecovery();

  audio.pause();

  // 釋放直播串流連線
  audio.removeAttribute('src');
  audio.load();

  toggle.textContent = '▶ 播放電台';
  setStatus(message);
}

async function playCurrent() {
  setupAudioSession();

  const station = currentStation();

  if (!station.url) {
    radioWanted = false;
    setStatus('此電台請改用下方官方網站播放');
    updateStationUI();
    return;
  }

  cancelRecovery();

  const version = ++playbackVersion;
  radioWanted = true;

  if (audio.getAttribute('src') !== station.url) {
    audio.src = station.url;
  }

  setStatus(`正在連線 ${station.name}…`);
  toggle.textContent = '❚❚ 暫停電台';

  try {
    await audio.play();

    if (version !== playbackVersion || !radioWanted) {
      return;
    }

    toggle.textContent = '❚❚ 暫停電台';
    setStatus(`正在播放：${station.name}`);
    console.log('電台播放成功：', station.name);
  } catch (err) {
    if (version !== playbackVersion) {
      return;
    }

    console.error('電台播放失敗：', err);
    radioWanted = false;
    setStatus('無法播放這個電台，請切換其他電台試試');
    toggle.textContent = '▶ 播放電台';
  }
}

/* =====================================================
   音訊自動恢復
===================================================== */

async function restoreRadio(reason = '') {
  if (timerCuePlaying) return;
  if (!radioWanted) return;
  if (recoveringRadio) return;
  if (!currentStation().url) return;

  setupAudioSession();

  if (!audio.paused && !audio.ended) {
    return;
  }

  const version = playbackVersion;
  recoveringRadio = true;

  console.log('嘗試恢復收音機：', reason);

  try {
    await audio.play();

    if (version !== playbackVersion || !radioWanted) {
      return;
    }

    toggle.textContent = '❚❚ 暫停電台';
    setStatus(`正在播放：${currentStation().name}`);
    console.log('收音機恢復成功');
  } catch (err) {
    if (version !== playbackVersion || !radioWanted) {
      return;
    }

    console.warn('收音機恢復失敗：', err);
    radioWanted = false;
    toggle.textContent = '▶ 播放電台';
    setStatus('音訊已中斷，請按播放重新連線');
  } finally {
    recoveringRadio = false;
  }
}

function scheduleRecovery(delay = 300, reason = '') {
  cancelRecovery();

  if (!radioWanted) return;

  recoveryTimer = setTimeout(() => {
    recoveryTimer = null;
    restoreRadio(reason);
  }, delay);
}

/* =====================================================
   播放按鈕與電台切換
===================================================== */

async function onToggle() {
  if (radioWanted) {
    radioWanted = false;
    playbackVersion++;
    cancelRecovery();

    audio.pause();

    toggle.textContent = '▶ 播放電台';
    setStatus('已暫停');
    return;
  }

  // 利用播放電台的點擊，先啟用計時器提示音。
  void window.timerEnableSound();
  await playCurrent();
}

function onStationChange() {
  const wasPlaying = radioWanted;

  stopPlayback('已切換電台');

  currentIndex = Number(select.value) || 0;
  updateStationUI();
  setStatus(`已選擇：${currentStation().name}`);

  if (wasPlaying) {
    playCurrent();
  }
}

/* =====================================================
   收音機事件
===================================================== */

audio.addEventListener('playing', () => {
  if (!radioWanted) return;

  toggle.textContent = '❚❚ 暫停電台';
  setStatus(`正在播放：${currentStation().name}`);
});

audio.addEventListener('pause', () => {
  console.log('收音機發生 pause 事件');

  if (radioWanted) {
    setStatus('音訊暫時中斷，等待恢復…');
    scheduleRecovery(300, '系統暫停音訊');
  } else {
    toggle.textContent = '▶ 播放電台';
  }
});

audio.addEventListener('waiting', () => {
  if (radioWanted) {
    setStatus('緩衝中…');
  }
});

audio.addEventListener('stalled', () => {
  if (radioWanted) {
    console.warn('收音機串流暫時停滯');
    setStatus('串流連線暫時停滯…');
  }
});

audio.addEventListener('ended', () => {
  if (radioWanted) {
    scheduleRecovery(500, '串流播放結束');
  }
});

audio.addEventListener('error', () => {
  if (!radioWanted) return;

  console.error('收音機音訊錯誤：', audio.error);

  radioWanted = false;
  cancelRecovery();

  toggle.textContent = '▶ 播放電台';
  setStatus('串流播放失敗，請切換其他電台或重新播放');
});

toggle.addEventListener('click', onToggle);

stop.addEventListener('click', () => {
  stopPlayback('已停止');
});

select.addEventListener('change', onStationChange);

/* =====================================================
   運動計時器槍聲提示
===================================================== */

function createTimerCue(context) {
  const duration = 0.20;
  const sampleRate = context.sampleRate;
  const buffer = context.createBuffer(
    1,
    Math.ceil(duration * sampleRate),
    sampleRate
  );
  const samples = buffer.getChannelData(0);
  let lowNoise = 0;

  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate;
    const noise = Math.random() * 2 - 1;
    lowNoise += 0.12 * (noise - lowNoise);

    const attack = Math.min(t / 0.001, 1);
    const crack = noise * 0.38 * Math.exp(-t / 0.012);
    const tail = lowNoise * 0.44 * Math.exp(-t / 0.030);
    const thump =
      Math.sin(2 * Math.PI * 105 * t) * 0.15 * Math.exp(-t / 0.021);

    samples[i] = attack * (crack + tail + thump);
  }

  return buffer;
}

// 可在「開始計時」按鈕的點擊事件中呼叫。
window.timerEnableSound = async () => {
  try {
    const AudioContextClass =
      window.AudioContext || window.webkitAudioContext;

    if (!AudioContextClass) return false;

    if (!timerAudioContext) {
      timerAudioContext = new AudioContextClass();
    }

    if (!timerCueBuffer) {
      timerCueBuffer = createTimerCue(timerAudioContext);
    }

    if (timerAudioContext.state !== 'running') {
      await timerAudioContext.resume();
    }

    return timerAudioContext.state === 'running';
  } catch (error) {
    console.warn('無法啟用計時器提示音：', error);
    return false;
  }
};

// 沿用計時器原本的 timerSpeak(...)，每次呼叫播放一次短音效。
window.timerSpeak = async () => {
  if (!(await window.timerEnableSound())) return;
  if (timerCuePlaying) return;

  const cue = timerAudioContext.createBufferSource();
  cue.buffer = timerCueBuffer;
  cue.connect(timerAudioContext.destination);

  const shouldResumeRadio = radioWanted;
  const version = playbackVersion;

  const finishCue = () => {
    timerCuePlaying = false;
    cue.disconnect();

    // 如果使用者停止、暫停或切換了電台，就以最新操作為準。
    if (shouldResumeRadio && radioWanted && version === playbackVersion) {
      void restoreRadio('計時器槍聲播完');
    }
  };

  cue.onended = finishCue;
  timerCuePlaying = true;

  if (shouldResumeRadio) {
    cancelRecovery();
    audio.pause();
  }

  try {
    cue.start();
  } catch (error) {
    finishCue();
    console.warn('無法播放計時器槍聲：', error);
  }
};

這裡用 audio.pause(

/* =====================================================
   Audio Session 狀態監聽
===================================================== */

if ('audioSession' in navigator) {
  try {
    navigator.audioSession.addEventListener('statechange', () => {
      const state = navigator.audioSession.state;

      console.log('Audio Session 狀態：', state);

      if (state === 'active' && radioWanted) {
        scheduleRecovery(300, 'Audio Session 恢復');
      }
    });
  } catch (err) {
    console.warn('無法監聽 Audio Session：', err);
  }
}

/* =====================================================
   螢幕常亮
===================================================== */

window.timerWake = async (enable) => {
  let msg = '';
  wakeWanted = enable;

  try {
    if (enable) {
      if (!('wakeLock' in navigator)) {
        throw new Error('瀏覽器不支援螢幕常亮');
      }

      if (wakePending) return;

      if (wakeLock && !wakeLock.released) {
        return;
      }

      wakePending = true;

      try {
        const lock = await navigator.wakeLock.request('screen');

        // 申請期間如果已停止計時，立即釋放。
        if (!wakeWanted) {
          await lock.release();
          return;
        }

        wakeLock = lock;

        lock.addEventListener('release', () => {
          console.log('Wake Lock 已釋放');

          if (wakeLock === lock) {
            wakeLock = null;
          }
        });

        msg = '螢幕常亮已啟用';
      } finally {
        wakePending = false;
      }
    } else {
      if (wakeLock) {
        const lock = wakeLock;
        wakeLock = null;
        await lock.release();
      }

      msg = '已停止螢幕常亮';
    }
  } catch (err) {
    console.warn('Wake Lock 錯誤：', err);
    msg = '無法保持螢幕常亮（可能是系統限制）';
  }

  const wakeStatus = document.getElementById('wake-status');

  if (wakeStatus) {
    wakeStatus.textContent = msg || '螢幕常亮須保持網頁在前景';
  }
};

/* =====================================================
   回到 Safari 前景時恢復播放及螢幕常亮
===================================================== */

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    setupAudioSession();

    if (radioWanted) {
      scheduleRecovery(300, '網頁回到前景');
    }

    if (window.timerIsRunning && document.getElementById('wake').checked) {
      window.timerWake(true);
    }
  }
});

/* =====================================================
   初始化
===================================================== */

populateSelect();
updateStationUI();
setStatus('請先選擇電台，再按播放');
