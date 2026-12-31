/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

const rawFiles = import.meta.glob('../oten-cpp/**/*', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

export interface NativeSourceFile {
  path: string;
  content: string;
  lineCount: number;
  sizeBytes: number;
}

const FILES: NativeSourceFile[] = Object.entries(rawFiles)
  .map(([key, content]) => {
    const text = typeof content === 'string' ? content : '';
    return {
      path: key.replace(/^(\.\.\/)+oten-cpp\//, ''),
      content: text,
      lineCount: text.split('\n').length,
      sizeBytes: new TextEncoder().encode(text).byteLength,
    };
  })
  .sort((a, b) => a.path.localeCompare(b.path));

export function listNativeSources(): NativeSourceFile[] {
  return FILES;
}
