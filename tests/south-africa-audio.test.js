import test from 'node:test';
import assert from 'node:assert/strict';
import { ECHO_AUDIO_META } from '../src/content/echoAudioCueMap.js';
import { TOPOS_COPY, TOPOS_CUES, toposPhraseDuration } from '../src/content/SouthAfricaTopos.js';
import { SOUTH_AFRICA_INTERACTIONS } from '../src/content/SouthAfricaInteractions.js';
import { NEVADA_INTERACTIONS } from '../src/content/NevadaInteractions.js';
import { hoverCueId, objectCueIds, ritualCueId, danceCueId, EchoCuePlayer } from '../src/audio/EchoCuePlayer.js';
import { WORLD_CAPTIONS, worldCaption, RETURN_LINES, SOUTH_AFRICA_RETURN_LINES } from '../src/content/WorldUiCopy.js';
import { CHARACTER_DIALOGUE, DANCE_NARRATION, SOUTH_AFRICA_CHARACTER_DIALOGUE, SOUTH_AFRICA_DANCE_NARRATION } from '../src/content/WorldNarration.js';
import { WORLD_PRESENTATION } from '../src/content/WorldPresentation.js';
import { SouthAfricaToposExperience } from '../src/interaction/SouthAfricaToposExperience.js';
import { EXPERIENCE_STATES } from '../src/config.js';

test('South Africa dialogue preserves Korean and selects Afrikaans throughout the visit', () => {
  for (let role = 0; role < CHARACTER_DIALOGUE.length; role++) {
    assert.equal(SOUTH_AFRICA_CHARACTER_DIALOGUE[role].length, CHARACTER_DIALOGUE[role].length);
    SOUTH_AFRICA_CHARACTER_DIALOGUE[role].forEach(([ko, local], index) => {
      assert.equal(ko, CHARACTER_DIALOGUE[role][index][0]);
      assert.notEqual(local, CHARACTER_DIALOGUE[role][index][1]);
    });
  }
  SOUTH_AFRICA_DANCE_NARRATION.forEach(([ko, local], index) => {
    assert.equal(ko, DANCE_NARRATION[index][0]); assert.notEqual(local, DANCE_NARRATION[index][1]);
    assert.equal(danceCueId('southafrica', index), `AF-D0${index + 1}`);
  });
  for (const key of ['danceHover', 'nextCoordinate', 'nextCoordinateError']) {
    assert.equal(worldCaption('southafrica', key)[0], WORLD_CAPTIONS[key][0]);
    assert.notEqual(worldCaption('southafrica', key)[1], WORLD_CAPTIONS[key][1]);
    assert.deepEqual(worldCaption('nevada', key), WORLD_CAPTIONS[key]);
  }
  assert.equal(WORLD_CAPTIONS.characterQuestion.afrikaans, 'Wie is jy?');
  assert.notEqual(WORLD_PRESENTATION.southafrica.defaultCaption.local, WORLD_PRESENTATION.nevada.defaultCaption.local);
  SOUTH_AFRICA_RETURN_LINES.forEach(([ko, local], index) => {
    assert.equal(ko, RETURN_LINES[index][0]);
    if (index > 0) assert.notEqual(local, RETURN_LINES[index][1]);
  });
});

test('an unavailable Afrikaans dance take stops previous audio instead of falling back to English', () => {
  const previous = globalThis.Audio;
  globalThis.Audio = class {
    addEventListener() {} pause() { this.paused = true; }
    removeAttribute() {} play() { this.paused = false; return Promise.resolve(); }
  };
  try {
    const player = new EchoCuePlayer();
    assert.equal(player.play(danceCueId('nevada', 0)), true);
    assert.equal(player.play(danceCueId('southafrica', 0)), false);
    assert.equal(player.currentId, null); assert.equal(player.audio.paused, true);
  } finally { globalThis.Audio = previous; }
});

test('South Africa circle uses five Afrikaans recordings that fit the camera shots', () => {
  const captions = WORLD_CAPTIONS.ritualRecognitionAfrikaans;
  assert.equal(captions.length, 5);
  captions.forEach(([, local], index) => {
    const id = ritualCueId('southafrica', index);
    assert.equal(id, `AF-R${String(index + 1).padStart(2, '0')}`);
    assert.equal(ECHO_AUDIO_META[id]?.text, local);
    assert.ok(ECHO_AUDIO_META[id].durationMs > 0);
    assert.ok(ECHO_AUDIO_META[id].durationMs + 150 < 3400, `${id} must finish before the next shot`);
    assert.notEqual(id, ritualCueId('nevada', index));
  });
});

test('all five South Africa hover recordings and sixteen installation lines match Afrikaans subtitles', () => {
  let lines = 0;
  for (const [id, copy] of Object.entries(TOPOS_COPY)) {
    assert.equal(ECHO_AUDIO_META[hoverCueId('southafrica', copy.title)].text, copy.hover[1]);
    for (const [phase, cues] of Object.entries(TOPOS_CUES[id])) {
      if (phase === 'hover') continue;
      const phrases = Array.isArray(copy[phase][0]) ? copy[phase] : [copy[phase]];
      assert.equal(cues.length, phrases.length);
      cues.forEach((cue, index) => {
        lines++;
        assert.equal(ECHO_AUDIO_META[cue].text, phrases[index][1]);
        assert.ok(toposPhraseDuration(id, phase, index) * 1000 >= ECHO_AUDIO_META[cue].durationMs + 149);
      });
    }
  }
  assert.equal(lines, 16);
  const dc = SOUTH_AFRICA_INTERACTIONS['Data Center'];
  assert.equal(ECHO_AUDIO_META[hoverCueId('southafrica', 'Data Center')].text, dc.hover[1]);
});

test('archive keeps the common Korean story with four Afrikaans recordings in order', () => {
  const content = SOUTH_AFRICA_INTERACTIONS['Data Center'];
  assert.deepEqual(content.phrases.map(p => p[0]), NEVADA_INTERACTIONS['Data Center'].phrases.map(p => p[0]));
  const cues = objectCueIds('southafrica', 'Data Center');
  assert.deepEqual(cues, ['AF-O01', 'AF-O02', 'AF-O03', 'AF-O04']);
  cues.forEach((cue, index) => assert.equal(ECHO_AUDIO_META[cue].text, content.phrases[index][1]));
  assert.deepEqual(objectCueIds('nevada', 'Data Center'), ['EN-O01', 'EN-O02', 'EN-O03', 'EN-O04']);
});

test('installation voice plays once, waits for buffering and the last syllable, and stops on exit', () => {
  const previous = globalThis.window;
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  try {
    const played = [], captions = [];
    const player = {
      currentId: null, blocked: false, audio: { paused: false, readyState: 4, ended: false },
      play(id) { played.push(id); this.currentId = id; this.audio.ended = false; },
      stop() { this.currentId = null; },
    };
    const world = { topos: { reset() {} } };
    const app = { world, currentWorld: 'southafrica', worldRenderingEnabled: true, cuePlayer: player,
      cameraController: { state: EXPERIENCE_STATES.INTERACTIVE_OBJECT_FOCUS },
      stage: { dataset: {}, classList: { remove() {} } },
      caption: { showOverride(...text) { captions.push(text); }, hideOverride() {}, clearOverride() {} },
      onWorldClick() {}, returnFromInteractiveObject() { assert.fail('must finish the full voice before return'); } };
    const experience = new SouthAfricaToposExperience(app);
    experience.sound = () => {};
    experience.active = { world }; experience.state.open('wind');
    experience.update(.016); experience.update(.016);
    assert.deepEqual(played, ['AF-T04']);
    player.audio.paused = true;
    const elapsed = experience.state.elapsed;
    experience.update(.1); assert.equal(experience.state.elapsed, elapsed);
    player.audio.paused = false;
    experience.act(); experience.act(); experience.act();
    assert.equal(player.currentId, 'AF-T04', 'extra clicks do not interrupt the opening line');
    player.audio.ended = true;
    experience.state.elapsed = toposPhraseDuration('wind', 'ready', 0);
    experience.update(.016);
    assert.equal(player.currentId, 'AF-T05', 'automatic phase advance starts the next line');
    experience.update(.016); assert.equal(played.at(-1), 'AF-T05');
    experience.state.elapsed = toposPhraseDuration('wind', 'gust', 0) - .01;
    experience.update(.1); assert.equal(played.at(-1), 'AF-T05', 'do not interrupt late playback');
    player.currentId = null; player.audio.ended = true;
    experience.update(.1); assert.equal(played.at(-1), 'AF-T06');
    assert.deepEqual(captions.at(-1), TOPOS_COPY.wind.gust[1]);
    experience.cancel(); assert.equal(player.currentId, null);
    experience.update(.1); assert.equal(played.length, 3);
    experience.dispose();
  } finally { globalThis.window = previous; }
});
