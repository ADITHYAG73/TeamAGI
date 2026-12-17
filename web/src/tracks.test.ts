import { describe, expect, it } from 'vitest';
import { isUnlocked, nextLessonId, TRACK_LESSON_ORDER } from './machine';
import { TRACKS, TRACK_BY_ID, trackForLesson, trackLessonIds, unitForLesson } from './tracks';
import { LESSON_IDS, type LessonId } from './types';

describe('curriculum tracks', () => {
  it('four tracks cover all eleven lessons exactly once', () => {
    expect(LESSON_IDS).toHaveLength(11);
    expect(TRACKS).toHaveLength(4);
    const all = TRACKS.flatMap(trackLessonIds);
    expect(all).toHaveLength(LESSON_IDS.length);
    expect(new Set(all).size).toBe(LESSON_IDS.length);
    for (const id of LESSON_IDS) expect(all).toContain(id);
    expect(TRACK_LESSON_ORDER).toEqual(TRACKS.map(trackLessonIds));
    for (const id of LESSON_IDS) {
      expect(trackForLesson(id)).not.toBeNull();
      expect(unitForLesson(id)?.lessonIds).toContain(id);
    }
    expect(TRACK_BY_ID.nlp.title).toContain('Language');
    // Retrieval (vector databases & RAG) follows attention in the language track.
    const nlpUnits = TRACK_BY_ID.nlp.units.map((u) => u.id);
    expect(nlpUnits.indexOf('retrieval')).toBe(nlpUnits.indexOf('attention') + 1);
    expect(unitForLesson('rag')?.id).toBe('retrieval');
    expect(TRACK_BY_ID['computer-vision'].title).toContain('Vision');
  });

  it('each track unlocks sequentially from its own first lesson', () => {
    for (const track of TRACKS) {
      const ids = trackLessonIds(track);
      expect(isUnlocked(ids[0], [])).toBe(true);
      if (ids.length > 1) expect(isUnlocked(ids[1], [])).toBe(false);
      for (let i = 1; i < ids.length; i++) {
        expect(isUnlocked(ids[i], ids.slice(0, i))).toBe(true);
        expect(isUnlocked(ids[i], ids.slice(0, i - 1))).toBe(false);
      }
    }
  });

  it('nextLessonId walks tracks in order and suggests the first unlocked incomplete lesson', () => {
    expect(nextLessonId([])).toBe('regression');
    expect(nextLessonId(['regression'])).toBe('training');
    expect(nextLessonId(['regression', 'training', 'classification', 'neuron'])).toBe('backprop');
    const all = [...LESSON_IDS] as LessonId[];
    expect(nextLessonId(all)).toBeNull();
  });
});
