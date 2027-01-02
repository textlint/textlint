import path from "node:path";
import { Minimatch } from "minimatch";
import type { TextlintKernelDescriptor } from "@textlint/kernel";

export type SelectedDescriptor = {
    /**
     * Descriptor for the file. It has no entries.
     */
    descriptor: TextlintKernelDescriptor;
    kernelOptions: ReturnType<TextlintKernelDescriptor["toKernelOptions"]>;
    extensions: string[];
    /**
     * false if the config has entries, and the file matches none of them
     */
    hasEntry: boolean;
};

const createMatcher = (pattern: string): Minimatch => {
    // The path to match has no `./` at the start
    return new Minimatch(pattern.replace(/^(\.\/)+/, ""), { dot: true, nonegate: true, nocomment: true });
};

/**
 * Return a function that selects the descriptor for a file path.
 * The first entry that matches the file is used as it is, and it is not merged with the other entries.
 * The kernel options are prepared once for each entry, because many files share an entry.
 */
export const createDescriptorSelector = (
    descriptor: TextlintKernelDescriptor,
    { cwd }: { cwd: string }
): ((filePath: string) => SelectedDescriptor) => {
    const createSelected = (target: TextlintKernelDescriptor, hasEntry: boolean): SelectedDescriptor => ({
        descriptor: target,
        kernelOptions: target.toKernelOptions(),
        extensions: target.availableExtensions,
        hasEntry
    });
    if (descriptor.entries.length === 0) {
        const selected = createSelected(descriptor, true);
        return () => selected;
    }
    const selectedForEntry = new Map(
        descriptor.entries.map((entry) => [entry, createSelected(entry.descriptor, true)])
    );
    const selectedForOthers = createSelected(descriptor.withoutEntries(), false);
    const matchers = new Map(
        descriptor.entries.flatMap((entry) => entry.files).map((pattern) => [pattern, createMatcher(pattern)])
    );
    const baseDir = descriptor.configBaseDir ? path.resolve(descriptor.configBaseDir) : cwd;
    return (filePath) => {
        const relativePath = path.relative(baseDir, path.resolve(cwd, filePath)).split(path.sep).join("/");
        const entry = descriptor.findEntry((pattern) => matchers.get(pattern)?.match(relativePath) ?? false);
        return (entry && selectedForEntry.get(entry)) ?? selectedForOthers;
    };
};
