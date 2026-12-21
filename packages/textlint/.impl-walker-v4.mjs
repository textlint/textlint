// @secretlint/walker for the search, minimatch for the ignore patterns (as the ignore of glob does)
// - symbolic links: listed, not followed (glob follows a linked directory one level in some patterns)
// - a pattern that is the path of a directory finds nothing (like `nodir: true`)
import fs from "node:fs";
import path from "node:path";
import { walkSync } from "@secretlint/walker";
import { Minimatch } from "minimatch";
const isDirectory = (file) => {
    try {
        return fs.statSync(file).isDirectory();
    } catch {
        return false;
    }
};
const toPosix = (p) => (path.sep === "/" ? p : p.split(path.sep).join("/"));
// The options that glob uses for its `ignore` option
const IGNORE_OPTIONS = { dot: true, optimizationLevel: 2, nocomment: true, nonegate: true };
export const search = (patterns, { cwd, ignore }) => {
    const filePatterns = patterns.filter((pattern) => !isDirectory(path.resolve(cwd, pattern)));
    if (filePatterns.length === 0) return [];
    const files = walkSync({ cwd, patterns: filePatterns, followSymlinks: false, listSymlinks: true });
    const relativeIgnores = [];
    const absoluteIgnores = [];
    for (const pattern of ignore) {
        const stripped = pattern.replace(/^(\.\/)+/, "");
        (path.isAbsolute(stripped) ? absoluteIgnores : relativeIgnores).push(new Minimatch(stripped, IGNORE_OPTIONS));
    }
    const posixCwd = toPosix(cwd);
    const results = [];
    for (const file of files) {
        const relative = file.startsWith(`${posixCwd}/`) ? file.slice(posixCwd.length + 1) : toPosix(path.relative(cwd, file));
        if (relativeIgnores.some((m) => m.match(relative) || m.match(`${relative}/`))) continue;
        if (absoluteIgnores.some((m) => m.match(file) || m.match(`${file}/`))) continue;
        results.push(path.resolve(file));
    }
    return results;
};
