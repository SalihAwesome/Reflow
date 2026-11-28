import { describe, expect, test, vi } from 'vitest';
import fixtures from '../../supabase/seed/fake-read-box-replies.json';
import { modelReplySchema, parseBoxReply, type ModelReply } from '../lib/ai/box-reader';

vi.mock('server-only', () => ({}));

const replies = fixtures.replies as unknown as Record<keyof typeof fixtures.replies, ModelReply>;

test('the fixture file is marked fake', () => {
  expect(fixtures.fake).toBe(true);
});

test('a recorded reply with all four fields parses into a reading', () => {
  expect(parseBoxReply(replies.read).result).toEqual({
    kind: 'read',
    fake: false,
    fields: {
      brand: { value: 'SYNTHETIC-BRAND', confidence: 0.97 },
      activeIngredient: { value: 'synthetic-ingredient', confidence: 0.95 },
      strength: { value: 'synthetic-strength', confidence: 0.93 },
      form: { value: 'synthetic-form', confidence: 0.9 },
    },
  });
});

describe('a reply that does not give four readable fields becomes "unreadable"', () => {
  test.each([
    ['missingField', 'reply-not-parsed'],
    ['nullStrength', 'field-unreadable'],
    ['modelSaysUnreadable', 'model-reported-unreadable'],
    ['extraDoseField', 'reply-not-parsed'],
    ['confidenceAboveOne', 'reply-not-parsed'],
    ['notJson', 'reply-not-parsed'],
    ['noContent', 'reply-not-parsed'],
    ['otherFinishReason', 'reply-not-parsed'],
    ['truncated', 'truncated'],
  ] as const)('%s', (name, reason) => {
    expect(parseBoxReply(replies[name]).result).toEqual({ kind: 'unreadable', fake: false, reason });
  });
});

test('the output schema asks for the printed strength and no dose or frequency', () => {
  const keys = Object.keys(modelReplySchema.shape).sort();
  expect(keys).toEqual(['activeIngredient', 'brand', 'form', 'readable', 'strength']);
  expect(modelReplySchema.shape.strength.description).toMatch(/printed/i);
});

test('the parsed fields stay with the reading for the log, even when unreadable', () => {
  expect(parseBoxReply(replies.nullStrength).parsed?.strength).toEqual({ value: null, confidence: 0 });
  expect(parseBoxReply(replies.notJson).parsed).toBeNull();
});
