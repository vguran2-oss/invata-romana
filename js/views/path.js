// Lernpfad: verschlungener Weg mit freischaltbaren Stationen.
import { esc } from '../ui.js';
import { isDone, isUnlocked, nextLesson } from '../learning.js';

const WIGGLE = [0, 34, 56, 34, 0, -34, -56, -34]; // seitlicher Versatz in px

export function pathHTML(content, progress) {
  const next = nextLesson(content, progress);
  return content.units
    .map((unit, ui) => {
      const doneCount = unit.lessons.filter((l) => isDone(progress, l.id)).length;
      const stations = unit.lessons
        .map((lesson, i) => {
          const done = isDone(progress, lesson.id);
          const unlocked = isUnlocked(content, progress, lesson.id);
          const current = next?.lesson.id === lesson.id;
          const state = done ? 'done' : current ? 'current' : unlocked ? 'open' : 'locked';
          const icon = lesson.test ? (done ? '🏆' : '🎯') : done ? '⭐' : unlocked ? String(i + 1) : '🔒';
          const label = `${lesson.test ? 'Test' : 'Lektion ' + (i + 1)}: ${lesson.title}. ${{ done: 'Abgeschlossen', current: 'Als Nächstes', open: 'Freigeschaltet', locked: 'Gesperrt' }[state]}`;
          return `<li class="station-row" style="--dx:${WIGGLE[i % WIGGLE.length]}px">
            <button class="station ${state} ${lesson.test ? 'test' : ''}" data-action="open-lesson" data-id="${esc(lesson.id)}" data-state="${state}" aria-label="${esc(label)}">
              <span aria-hidden="true">${icon}</span>
            </button>
            <span class="station-title" aria-hidden="true">${esc(lesson.title)}</span>
            ${current ? '<span class="start-flag" aria-hidden="true">START</span>' : ''}
          </li>`;
        })
        .join('');
      return `<section class="unit" aria-labelledby="unit-${ui}">
        <div class="unit-head">
          <div class="unit-emoji" aria-hidden="true">${unit.emoji}</div>
          <div>
            <p class="unit-kicker">Unit ${ui + 1} · ${doneCount}/${unit.lessons.length}</p>
            <h2 id="unit-${ui}">${esc(unit.title)}</h2>
          </div>
          <button class="icon-btn" data-action="unit-tip" data-id="${esc(unit.id)}" aria-label="Tipp-Karte zu ${esc(unit.title)}">💡</button>
        </div>
        <ol class="stations">${stations}</ol>
      </section>`;
    })
    .join('');
}
