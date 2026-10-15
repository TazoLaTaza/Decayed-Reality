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
    let right: number;
    if (keys.length > 8) {
        let low = 1, high = keys.length - 1;
        while (low < high) {
            const mid = (low + high) >>> 1;
            if (keys[mid] > time) high = mid;
            else low = mid + 1;
        }
        right = low;
    } else {
        right = keys.findIndex(k => k > time);
    }
    const left = right - 1,
        t = (time - keys[left]) / (keys[right] - keys[left]),
        a = post(left),
        b = at(right, "pre"),
        entry = entries[right][1];
    const curved = !Array.isArray(entry) && entry.lerp_mode === "catmullrom";
    cached.time = time;
    if (curved) {
        const p0 = post(left - 1);
        const p3 = post(right + 1);
        const t2 = t * t;
        const t3 = t2 * t;
        const x = 0.5 * (2 * a[0] + (-p0[0] + b[0]) * t + (2 * p0[0] - 5 * a[0] + 4 * b[0] - p3[0]) * t2 + (-p0[0] + 3 * a[0] - 3 * b[0] + p3[0]) * t3);
        const y = 0.5 * (2 * a[1] + (-p0[1] + b[1]) * t + (2 * p0[1] - 5 * a[1] + 4 * b[1] - p3[1]) * t2 + (-p0[1] + 3 * a[1] - 3 * b[1] + p3[1]) * t3);
        const z = 0.5 * (2 * a[2] + (-p0[2] + b[2]) * t + (2 * p0[2] - 5 * a[2] + 4 * b[2] - p3[2]) * t2 + (-p0[2] + 3 * a[2] - 3 * b[2] + p3[2]) * t3);
        return (cached.sample = [x, y, z]);
    }
    const x = a[0] + (b[0] - a[0]) * t;
    const y = a[1] + (b[1] - a[1]) * t;
    const z = a[2] + (b[2] - a[2]) * t;
    return (cached.sample = [x, y, z]);
};
