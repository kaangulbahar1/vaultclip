import { describe, expect, it } from 'vitest';
import { loginItemOptions } from '../electron/loginItem';

describe('loginItemOptions', () => {
  it('registers the Portable exe the user has, not the unpacked copy in %TEMP%', () => {
    const env = { PORTABLE_EXECUTABLE_FILE: 'D:\\Apps\\VaultClip-Portable-1.2.2.exe' };
    expect(loginItemOptions(true, env)).toEqual({ openAtLogin: true, path: 'D:\\Apps\\VaultClip-Portable-1.2.2.exe' });
  });

  it('passes the same path when turning it off', () => {
    const env = { PORTABLE_EXECUTABLE_FILE: 'D:\\Apps\\VaultClip-Portable-1.2.2.exe' };
    expect(loginItemOptions(false, env)).toEqual({ openAtLogin: false, path: 'D:\\Apps\\VaultClip-Portable-1.2.2.exe' });
  });

  it('keeps the default (the running exe) for the installed app and dev builds', () => {
    expect(loginItemOptions(true, {})).toEqual({ openAtLogin: true });
    expect(loginItemOptions(false, { PORTABLE_EXECUTABLE_FILE: '' })).toEqual({ openAtLogin: false });
  });
});
