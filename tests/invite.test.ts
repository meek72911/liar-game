import { describe, expect, it } from 'vitest';
import { DEFAULT_SERVER_URL, inviteLink } from '../src/client/net';

describe('invite link', () => {
  it('in the Android app uses the default server, not https://localhost', () => {
    expect(inviteLink('ABCD', true, DEFAULT_SERVER_URL, 'https://localhost')).toBe('https://liar-game-2vuv.onrender.com/?join=ABCD');
  });
  it('in the Android app uses a custom server from Settings', () => {
    expect(inviteLink('ABCD', true, 'https://my.example.com', 'https://localhost')).toBe('https://my.example.com/?join=ABCD');
  });
  it('falls back to the default server when none is configured', () => {
    expect(inviteLink('ABCD', true, undefined, 'https://localhost')).toBe('https://liar-game-2vuv.onrender.com/?join=ABCD');
  });
  it('on the web uses the page origin', () => {
    expect(inviteLink('ABCD', false, undefined, 'https://play.example.com')).toBe('https://play.example.com/?join=ABCD');
  });
});
