/**
 * Copying a folder in this process: the tree `fs.cpSync(from, to, { recursive: true })` copies, without the failure it
 * has on Windows when a path is outside ASCII (`C:\Users\<a name in Chinese>`, the shape of a profile folder there). A
 * destination like that answers `EIO, Access is denied` (nodejs/node#61878); a source like it ends the process in a
 * fail-fast of the C++ side, with no error for JavaScript to catch. Artifacts live under the person's profile, so
 * duplicating one, making a type from one and copying a runtime into the home all come through here.
 *
 * `fs.promises.cp` has neither failure (`runtime.ts` copies an update with it); a caller that cannot await uses this.
 */

import { chmodSync, copyFileSync, lstatSync, mkdirSync, readdirSync, readlinkSync, statSync, symlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export interface CopyTreeOptions {
  /** Asked of each source path before it is copied, as `fs.cpSync`'s `filter` is: `false` leaves it and what it holds out. */
  filter?: (source: string) => boolean;
  /** `true`: a symbolic link is copied as what it points to; `false` (the default, as in `fs.cpSync`): as the link it is. */
  dereference?: boolean;
}

/** Copies `from` to `to`: a file, or a folder with everything under it. */
export function copyTree(from: string, to: string, options: CopyTreeOptions = {}): void {
  const { filter, dereference = false } = options;
  if (filter && !filter(from)) return;
  const stats = (dereference ? statSync : lstatSync)(from);
  if (stats.isSymbolicLink()) {
    const target = readlinkSync(from);
    if (process.platform === 'win32') {
      // Windows makes a link to a folder without an elevated mode only as a junction, which takes an absolute target.
      if (statSync(from).isDirectory()) symlinkSync(resolve(dirname(from), target), to, 'junction');
      else symlinkSync(target, to, 'file');
    } else {
      symlinkSync(target, to);
    }
    return;
  }
  if (stats.isDirectory()) {
    mkdirSync(to, { recursive: true });
    for (const name of readdirSync(from)) copyTree(join(from, name), join(to, name), options);
    return;
  }
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
  // `cpSync` keeps a file's mode, and a runtime's scripts need theirs; Windows has no bit to keep.
  if (process.platform !== 'win32') chmodSync(to, stats.mode & 0o777);
}
