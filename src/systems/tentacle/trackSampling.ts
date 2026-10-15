export type XYZ = [number, number, number];
export type Keyframe = XYZ | { pre?: XYZ; post: XYZ; lerp_mode?: string };
export type Track = number | XYZ | Record<string, Keyframe>;
export type Transform = { rotation?: Track; position?: Track; scale?: Track };

const tracks = new WeakMap<
    Record<string, Keyframe>,
    { entries: [string, Keyframe][]; keys: number[]; time?: number; sample?: XYZ }
>();

export const sampleStormTrack = (track: Track | undefined, time: number, fallback: XYZ): XYZ => {
    if (track === undefined) return fallback;
    if (typeof track === "number") return [track, track, track];
    if (Array.isArray(track)) return track;
    let cached = tracks.get(track);
    if (!cached) {
        const entries = Object.entries(track).sort((a, b) => Number(a[0]) - Number(b[0]));
        cached = { entries, keys: entries.map(([key]) => Number(key)) };
        tracks.set(track, cached);
    }
    if (cached.time === time && cached.sample) return cached.sample;
    const { entries, keys } = cached,
        post = (index: number) => {
            const v = entries![Math.max(0, Math.min(keys.length - 1, index))][1];
            return Array.isArray(v) ? v : v.post;
        };
    const at = (index: number, side: "pre" | "post") => {
        const v = entries![index][1];
        return Array.isArray(v) ? v : v[side] ?? v.post;
    };
    if (time < keys[0]) return at(0, "pre");
    if (time === keys[0]) return post(0);
    if (time >= keys[keys.length - 1]) return post(keys.length - 1);
    const right = keys.findIndex(k => k > time),
        left = right - 1,
        t = (time - keys[left]) / (keys[right] - keys[left]),
        a = post(left),
        b = at(right, "pre"),
        entry = entries[right][1];
    const curved = !Array.isArray(entry) && entry.lerp_mode === "catmullrom";
    cached.time = time;
    return (cached.sample = a.map((v, axis) =>
        curved
            ? 0.5 *
              (2 * v +
                  (-post(left - 1)[axis] + b[axis]) * t +
                  (2 * post(left - 1)[axis] - 5 * v + 4 * b[axis] - post(right + 1)[axis]) * t * t +
                  (-post(left - 1)[axis] + 3 * v - 3 * b[axis] + post(right + 1)[axis]) * t * t * t)
            : v + (b[axis] - v) * t
    ) as XYZ);
};
