import { describe, expect, it } from 'vitest';
import { computeTrackTableHeight, ROW_HEIGHT } from '@/components/library/TrackTable';
import { resolveShortcutAction } from '@/hooks/useKeyboardShortcuts';

describe('Dynamic TrackTable height calculation', () => {
  it('returns zero height for empty lists', () => {
    expect(computeTrackTableHeight(0, 460)).toBe(0);
  });

  it('hugs a single track tightly with no dead void underneath', () => {
    expect(computeTrackTableHeight(1, 460)).toBe(ROW_HEIGHT);
    expect(computeTrackTableHeight(3, 460)).toBe(ROW_HEIGHT * 3);
  });

  it('caps large 5000-track libraries at available viewport height', () => {
    expect(computeTrackTableHeight(5000, 460)).toBe(460);
    expect(computeTrackTableHeight(5000, 320)).toBe(320);
  });
});

describe('Keyboard shortcut routing and input suppression', () => {
  it('maps 1-5 to panel toggles', () => {
    expect(resolveShortcutAction({ key: '1', code: 'Digit1' })).toEqual({
      type: 'toggle-panel',
      panel: 'home',
    });
    expect(resolveShortcutAction({ key: '2', code: 'Digit2' })).toEqual({
      type: 'toggle-panel',
      panel: 'library',
    });
    expect(resolveShortcutAction({ key: '3', code: 'Digit3' })).toEqual({
      type: 'toggle-panel',
      panel: 'albums',
    });
    expect(resolveShortcutAction({ key: '4', code: 'Digit4' })).toEqual({
      type: 'toggle-panel',
      panel: 'artists',
    });
    expect(resolveShortcutAction({ key: '5', code: 'Digit5' })).toEqual({
      type: 'toggle-panel',
      panel: 'playlists',
    });
  });

  it('maps Ctrl+K and Meta+K to focus-search', () => {
    expect(resolveShortcutAction({ key: 'k', code: 'KeyK', ctrlKey: true })).toEqual({
      type: 'focus-search',
    });
    expect(resolveShortcutAction({ key: 'K', code: 'KeyK', metaKey: true })).toEqual({
      type: 'focus-search',
    });
  });

  it('suppresses non-Escape shortcuts while focus is inside editable inputs', () => {
    expect(resolveShortcutAction({ key: '1', code: 'Digit1', isEditable: true })).toEqual({
      type: 'none',
    });
    expect(resolveShortcutAction({ key: ' ', code: 'Space', isEditable: true })).toEqual({
      type: 'none',
    });
    expect(
      resolveShortcutAction({ key: 'k', code: 'KeyK', ctrlKey: true, isEditable: true }),
    ).toEqual({ type: 'none' });
    expect(resolveShortcutAction({ key: 'Escape', code: 'Escape', isEditable: true })).toEqual({
      type: 'escape',
    });
  });
});
