/**
 * Small, dependency-free role avatars for the visualizer.
 *
 * Avatar families are intentionally curated and rendered locally. A team can
 * select a family through `system.avatarSet`; when omitted, the team id picks
 * one deterministically. Role ids remain the seed, so graph, chat, and role
 * lists always resolve the same avatar.
 */

const AVATAR_SET_IDS = ["adventurer", "bottts", "fun-emoji", "notionists"] as const;
export type StudioRoleAvatarSet = typeof AVATAR_SET_IDS[number];

/** Returns a deterministic SVG avatar for a role identity. */
export function studioRoleAvatarSvg(teamKey: string, roleId: string, attempt = 0, avatarSet?: string): string {
  const families = [
    { backgrounds: ["#fee2e2", "#ffedd5", "#fef3c7", "#fce7f3"], shirts: ["#be123c", "#c2410c", "#a16207", "#9d174d"], hair: ["#3f2d20", "#1f2937", "#4c1d95", "#713f12"] },
    { backgrounds: ["#dbeafe", "#e0f2fe", "#cffafe", "#dbeafe"], shirts: ["#1d4ed8", "#0369a1", "#0e7490", "#4338ca"], hair: ["#172554", "#164e63", "#312e81", "#334155"] },
    { backgrounds: ["#dcfce7", "#d1fae5", "#ecfccb", "#ede9fe"], shirts: ["#047857", "#15803d", "#4d7c0f", "#6d28d9"], hair: ["#14532d", "#064e3b", "#365314", "#4c1d95"] }
  ];
  const skinColors = ["#f8c9a5", "#e9a978", "#c9825b", "#8f5139"];
  const hashValue = (value: string): number => {
    let hash = 2166136261;
    for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
    return hash >>> 0;
  };
  const pick = <T,>(values: readonly T[], hash: number, offset: number): T => values[(hash + offset) % values.length] as T;
  const hash = hashValue(`${teamKey}:${roleId}:${attempt}`);
  const requestedSet = String(avatarSet || "").trim().toLowerCase();
  const selectedSet = (AVATAR_SET_IDS as readonly string[]).includes(requestedSet)
    ? requestedSet
    : AVATAR_SET_IDS[hashValue(`avatar-set:${teamKey}`) % AVATAR_SET_IDS.length];
  const escapeXml = (value: string): string => value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
  const normalizedRoleId = roleId.replace(/[^a-zA-Z0-9]+/g, "");
  const roleParts = roleId.split(/[^a-zA-Z0-9]+/).filter(Boolean);
  const roleInitials = (roleParts.length > 1
    ? roleParts.slice(0, 2).map((part) => part[0]).join("")
    : normalizedRoleId.slice(0, 2) || "?").toUpperCase();
  const roleLabel = escapeXml(roleId || "role");
  const family = families[hashValue(teamKey) % families.length];
  const background = pick(family.backgrounds, hash, 3);
  const shirt = pick(family.shirts, hash >>> 3, 5);
  const hair = pick(family.hair, hash >>> 5, 7);
  const skin = pick(skinColors, hash >>> 7, 11);
  const identityGlyph = (hash >>> 24) % 5;
  const glyph = identityGlyph === 0
    ? `<circle cx="10" cy="10" r="5" fill="#fff" opacity=".9"/><circle cx="10" cy="10" r="2" fill="${shirt}"/>`
    : identityGlyph === 1
      ? `<path d="M10 4 16 10 10 16 4 10Z" fill="#fff" opacity=".9"/><circle cx="10" cy="10" r="2" fill="${shirt}"/>`
      : identityGlyph === 2
        ? `<path d="M10 4 16 15H4Z" fill="#fff" opacity=".9"/><circle cx="10" cy="11" r="2" fill="${shirt}"/>`
        : identityGlyph === 3
          ? `<rect x="5" y="5" width="10" height="10" rx="2" fill="#fff" opacity=".9"/><circle cx="10" cy="10" r="2" fill="${shirt}"/>`
          : `<path d="M5 5h3v10H5ZM12 5h3v10h-3Z" fill="#fff" opacity=".9"/>`;
  const badge = `${glyph}<rect x="42" y="45" width="19" height="15" rx="5" fill="#111827" opacity=".88"/><text x="51.5" y="55.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="8" font-weight="800" fill="#fff">${roleInitials}</text>`;
  const frame = (body: string, fill = background): string => [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="${roleLabel} avatar">`,
    `<rect width="64" height="64" rx="18" fill="${fill}"/>`, body, badge, `</svg>`
  ].join("");

  if (selectedSet === "bottts") {
    const metal = ["#dbeafe", "#d1fae5", "#fef3c7", "#ede9fe"][hash % 4];
    const panel = ["#1e3a8a", "#065f46", "#92400e", "#5b21b6"][(hash >>> 2) % 4];
    const eye = (hash >>> 6) % 2 === 0 ? "#22d3ee" : "#fbbf24";
    const mouth = (hash >>> 7) % 2 === 0 ? "M22 39h20" : "M23 39h5m4 0h5m4 0h4";
    return frame([
      `<path d="M32 5v7" stroke="${panel}" stroke-width="3" stroke-linecap="round"/>`, `<circle cx="32" cy="5" r="3" fill="${eye}"/>`,
      `<rect x="8" y="20" width="8" height="19" rx="4" fill="${panel}"/><rect x="48" y="20" width="8" height="19" rx="4" fill="${panel}"/>`,
      `<rect x="14" y="12" width="36" height="38" rx="12" fill="${metal}" stroke="${panel}" stroke-width="3"/>`,
      `<rect x="20" y="23" width="8" height="8" rx="3" fill="${eye}"/><rect x="36" y="23" width="8" height="8" rx="3" fill="${eye}"/>`,
      `<path d="${mouth}" stroke="${panel}" stroke-width="3" stroke-linecap="round"/><path d="M19 50c2 7 8 10 13 10s11-3 13-10" fill="${panel}"/>`
    ].join(""));
  }

  if (selectedSet === "fun-emoji") {
    const face = ["#fde68a", "#fca5a5", "#93c5fd", "#86efac"][hash % 4];
    const accent = ["#7c2d12", "#9f1239", "#1e3a8a", "#14532d"][(hash >>> 2) % 4];
    const eyeShape = (hash >>> 5) % 2 === 0
      ? `<circle cx="23" cy="27" r="3" fill="${accent}"/><circle cx="41" cy="27" r="3" fill="${accent}"/>`
      : `<path d="M19 27h8m10 0h8" stroke="${accent}" stroke-width="3" stroke-linecap="round"/>`;
    const mouth = (hash >>> 8) % 3 === 0
      ? `<path d="M25 37 Q32 45 39 37" fill="none" stroke="${accent}" stroke-width="3" stroke-linecap="round"/>`
      : (hash >>> 8) % 3 === 1 ? `<circle cx="32" cy="39" r="4" fill="${accent}"/>` : `<path d="M25 40h14" stroke="${accent}" stroke-width="3" stroke-linecap="round"/>`;
    return frame([
      `<circle cx="32" cy="32" r="23" fill="${face}" stroke="${accent}" stroke-width="3"/>`,
      `<path d="M15 18Q22 7 32 14Q42 7 49 18" fill="none" stroke="${accent}" stroke-width="4" stroke-linecap="round"/>`, eyeShape, mouth,
      `<path d="M12 54Q32 47 52 54" fill="none" stroke="${accent}" stroke-width="4" stroke-linecap="round"/>`
    ].join(""));
  }

  if (selectedSet === "notionists") {
    const accent = ["#0f766e", "#2563eb", "#c2410c", "#7c3aed"][hash % 4];
    const secondary = ["#99f6e4", "#bfdbfe", "#fed7aa", "#ddd6fe"][(hash >>> 2) % 4];
    const shape = (hash >>> 5) % 3;
    const head = shape === 0 ? `<circle cx="32" cy="26" r="13" fill="${skin}"/>` : shape === 1 ? `<rect x="19" y="13" width="26" height="27" rx="10" fill="${skin}"/>` : `<path d="M19 22Q19 12 32 12t13 10v9q0 10-13 10t-13-10Z" fill="${skin}"/>`;
    return frame([
      `<path d="M7 64Q10 43 32 43T57 64Z" fill="${accent}"/><path d="M14 19Q20 5 32 10Q44 5 50 19L44 23Q32 16 20 23Z" fill="${accent}"/>`,
      head, `<path d="M23 26h4m10 0h4" stroke="#1f2937" stroke-width="2.5" stroke-linecap="round"/>`,
      `<path d="M27 34Q32 37 37 34" fill="none" stroke="#7c2d12" stroke-width="1.7" stroke-linecap="round"/><path d="M20 52h24v8H20Z" fill="${secondary}" opacity=".9"/>`
    ].join(""));
  }

  const hairStyle = (hash >>> 11) % 6;
  const faceX = 32 + ((hash >>> 13) % 5) - 2;
  const eyeY = 27 + ((hash >>> 16) % 3) - 1;
  const eyeGap = 5 + ((hash >>> 19) % 3);
  const mouth = (hash >>> 22) % 2 === 0 ? `M${faceX - 3} 36 Q${faceX} 39 ${faceX + 3} 36` : `M${faceX - 3} 37 Q${faceX} 35 ${faceX + 3} 37`;
  const hairPath = hairStyle === 0
    ? `M${faceX - 16} 27 C${faceX - 17} 10 ${faceX + 17} 8 ${faceX + 16} 28 C${faceX + 10} 21 ${faceX - 9} 20 ${faceX - 16} 27Z`
    : hairStyle === 1
      ? `M${faceX - 16} 25 C${faceX - 17} 10 ${faceX + 10} 7 ${faceX + 16} 21 L${faceX + 12} 28 C${faceX + 8} 20 ${faceX - 5} 17 ${faceX - 16} 25Z`
      : hairStyle === 2
        ? `M${faceX - 15} 23 C${faceX - 10} 9 ${faceX + 12} 10 ${faceX + 16} 23 L${faceX + 11} 20 L${faceX + 7} 25 L${faceX + 2} 18 L${faceX - 4} 25 L${faceX - 10} 18Z`
        : hairStyle === 3
          ? `M${faceX - 17} 24 C${faceX - 14} 8 ${faceX + 14} 7 ${faceX + 17} 24 L${faceX + 13} 38 L${faceX + 9} 26 C${faceX + 1} 20 ${faceX - 8} 20 ${faceX - 14} 28 L${faceX - 17} 24Z`
          : hairStyle === 4
            ? `M${faceX - 17} 26 C${faceX - 18} 6 ${faceX + 18} 6 ${faceX + 17} 26 C${faceX + 11} 18 ${faceX - 11} 18 ${faceX - 17} 26Z M${faceX - 17} 24 L${faceX - 13} 39 L${faceX - 8} 27Z M${faceX + 17} 24 L${faceX + 13} 39 L${faceX + 8} 27Z`
            : `M${faceX - 15} 27 C${faceX - 16} 11 ${faceX + 15} 10 ${faceX + 16} 27 L${faceX + 10} 23 L${faceX + 5} 28 L${faceX} 20 L${faceX - 6} 28 L${faceX - 11} 23Z`;
  return frame([
    `<path d="M9 64c2-13 10-22 23-22s21 9 23 22" fill="${shirt}"/><circle cx="${faceX}" cy="28" r="15" fill="${skin}"/>`,
    `<path d="${hairPath}" fill="${hair}"/><circle cx="${faceX - eyeGap}" cy="${eyeY}" r="1.7" fill="#1f2937"/><circle cx="${faceX + eyeGap}" cy="${eyeY}" r="1.7" fill="#1f2937"/>`,
    `<path d="${mouth}" fill="none" stroke="#7c2d12" stroke-width="1.5" stroke-linecap="round"/>`
  ].join(""));
}

export function studioRoleAvatarDataUri(teamKey: string, roleId: string, attempt = 0, avatarSet?: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(studioRoleAvatarSvg(teamKey, roleId, attempt, avatarSet))}`;
}

/** Allocates unique rendered avatars for the complete team role set. */
export function resolveStudioRoleAvatarDataUris(teamKey: string, roleIds: readonly string[], avatarSet?: string): Record<string, string> {
  const result: Record<string, string> = {};
  const used = new Set<string>();
  const uniqueRoleIds = [...new Set(roleIds.filter(Boolean))].sort((left, right) => left.localeCompare(right));
  for (const roleId of uniqueRoleIds) {
    for (let attempt = 0; attempt < 64; attempt += 1) {
      const svg = studioRoleAvatarSvg(teamKey, roleId, attempt, avatarSet);
      if (used.has(svg)) continue;
      used.add(svg);
      result[roleId] = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      break;
    }
    if (!result[roleId]) result[roleId] = studioRoleAvatarDataUri(teamKey, roleId, 64, avatarSet);
  }
  return result;
}
