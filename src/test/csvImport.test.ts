import { describe, expect, it } from 'vitest';
import { parseBrowserPasswordsCsv } from '../services/csvImport';

describe('csvImport', () => {
  it('parses Chrome/Edge exported CSV with notes and quoted commas', () => {
    const csv = `\uFEFFname,url,username,password,note
GitHub,https://github.com,dev@example.com,"p@ss,word""1","note, with comma"
Google,https://accounts.google.com,user@gmail.com,secret123,`;

    const entries = parseBrowserPasswordsCsv(csv);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toEqual({
      title: 'GitHub',
      url: 'https://github.com',
      username: 'dev@example.com',
      password: 'p@ss,word"1',
      notes: 'note, with comma',
    });
    expect(entries[1].title).toBe('Google');
  });

  it('parses Firefox CSV without name column by deriving hostname', () => {
    const csv = `"url","username","password","httpRealm","formActionOrigin","guid","timeCreated"
"https://www.vercel.com/login","khang1604","v-pass","","https://vercel.com","{1}","1700000"`;

    const entries = parseBrowserPasswordsCsv(csv);
    expect(entries).toHaveLength(1);
    expect(entries[0].title).toBe('vercel.com');
    expect(entries[0].username).toBe('khang1604');
    expect(entries[0].password).toBe('v-pass');
  });

  it('throws clear error if password column is missing', () => {
    const csv = `name,url,username\nSite,https://a.com,u`;
    expect(() => parseBrowserPasswordsCsv(csv)).toThrow(/password/i);
  });
});
