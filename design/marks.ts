// Footlights grid. Negative space stays transparent at tray size.
// RoleCall logo, sparkle path in its original coordinate system.
const star =
  "M207.06,84.49l-25.65-7.33c-23.49-6.62-41.85-24.98-48.47-48.47l-7.33-25.65c-1.03-2.5-3.89-3.69-6.39-2.67-1.21.5-2.17,1.46-2.67,2.67l-7.33,25.65c-6.62,23.49-24.98,41.85-48.47,48.47l-25.65,7.33c-2.5.71-3.95,3.31-3.24,5.81.45,1.57,1.67,2.8,3.24,3.24l25.65,7.33c23.49,6.62,41.85,24.98,48.47,48.47l7.33,25.65c.71,2.5,3.31,3.95,5.81,3.24,1.57-.45,2.8-1.67,3.24-3.24l7.33-25.65c6.62-23.49,24.98-41.85,48.47-48.47l25.65-7.33c2.5-.71,3.95-3.31,3.24-5.81-.45-1.57-1.67-2.8-3.24-3.24h0Z";
const at = (x: number, y: number, width: number) =>
  `translate(${x} ${y}) scale(${width / 178.1}) translate(-121.1 -89)`;
export const marks = {
  Resonance: [
    "M1 13a1.5 1.5 0 0 1 3 0v6a1.5 1.5 0 0 1-3 0ZM6 7a1.5 1.5 0 0 1 3 0v6L6 15ZM6 17l3 2v6a1.5 1.5 0 0 1-3 0ZM28 13a1.5 1.5 0 0 1 3 0v6a1.5 1.5 0 0 1-3 0ZM26 7a1.5 1.5 0 0 0-3 0v6l3 2ZM26 17l-3 2v6a1.5 1.5 0 0 0 3 0Z",
    "",
    at(16, 16, 17),
  ],
  Orbit: [
    "M1 25Q-1 17 18 5Q5 17 6 21Q8 24 21 17Q4 31 1 25ZM31 7Q33 15 14 27Q27 15 26 11Q24 8 11 15Q28 1 31 7Z",
    "",
    at(16, 15.8, 13),
  ],
  "Stage Door": [
    "M3 29V14A13 13 0 0 1 29 14V29L24 26V14A8 8 0 0 0 8 14V26ZM11 31V13L18 9V28Z",
    "",
    at(22, 19, 15),
  ],
  Wings: [
    "M1 5L13 14L16 23L19 14L31 5L27 18L16 30L5 18ZM6 13L14 24L11 16ZM26 13L18 24L21 16Z",
    "",
    at(16, 8, 14),
  ],
};
export const orbits = {
  "Cue Loop": [
    "M26.8 9.2C27.5 1 15 2 6 12C-4 23 2 34 16 27C21 24.5 26 19 29.5 12.8C26 16.7 18 22 12.5 22.5C1 23.5 14 6 22 6.7Q25 6.6 26.8 9.2Z",
    "",
    at(19.6, 13.4, 11.8),
  ],
  Sightline: [
    "M1 19C6 9 16 4 31 10C23 10 16 9 7 17L3 21ZM31 13C26 23 16 28 1 22C9 22 16 23 25 15L29 11Z",
    "",
    at(16, 16, 12),
  ],
  Flight: [
    "M1 8Q7 13 12 13Q20 5 26 5C38 5 28 23 10 28C19 23 27 14 25 10Q24 8 14 14L10 16L14 18Q6 19 1 8ZM1 18Q7 22 16 19Q7 27 1 18Z",
    "",
    at(17, 15.5, 12),
  ],
  Queue: [
    "M22.5 20Q32 8 25 4C18 0 3 10 2 20Q1 31 15 26L26 31L20 23L14 20Q5 26 8 18C11 9 27 2 23 13L19 20Z",
    "",
    at(15.6, 15.4, 11.6),
  ],
  Footlights: [
    "M2 18C-1 5 30 2 30 14C26 8 7 9 2 18ZM2 19Q13 25 30 15L26 23Q14 30 6 25ZM9 28Q15 30 23 26Q17 33 9 28Z",
    "",
    at(16, 14, 14),
  ],
};

export const glyphs = {
  Pair: [
    "M1 4H23V12H19V8H5V21H14V25H1ZM6 27H14V30H6Z",
    "M16 13H31V31H16ZM20 16V26H27V16ZM22 27V29H25V27Z",
  ],
  Models: [
    "M1 10L16 2L31 10L16 18ZM1 21L16 28L31 21V25L16 32L1 25Z",
    "M1 13L16 21L31 13V18L16 25L1 18Z",
  ],
  Limits: [
    "M4 2H7V30H4ZM14 2H17V30H14ZM24 2H27V30H24Z",
    "M1 7H10V14H1ZM11 17H20V24H11ZM21 10H30V17H21Z",
  ],
  Activity: [
    "M1 14H7L11 5L17 22L20 14H31V18H23L17 31L11 14L9 18H1Z",
    "M24 0Q25 6 31 7Q25 8 24 13Q23 8 17 7Q23 6 24 0Z",
  ],
  Startup: ["M9 5A14 14 0 1 0 23 5L21 10A9 9 0 1 1 11 10Z", "M13 1H19V17H13Z"],
  Key: [
    "M2 11A9 9 0 1 1 20 11A9 9 0 1 1 2 11ZM7 11A4 4 0 1 1 15 11A4 4 0 1 1 7 11Z",
    "M14 18L18 14L31 27L27 31L24 28L21 31L17 27L20 24Z",
  ],
  PenNib: [
    "M2 30L7 11L17 7L25 15L21 25L2 30ZM5 29L14 20A3.6 3.6 0 1 0 12 18L3 27Z",
    "M18 5L23 0L32 9L27 14Z",
  ],
  Trash: [
    "M5 11H27L25 30H7ZM10 14L11 26H13L12 14ZM15 14V26H17V14ZM20 14L19 26H21L22 14Z",
    "M2 5H10V1H22V5H30V9H2ZM13 4V5H19V4Z",
  ],
  Scan: [
    "M1 11V2H11V6H5V11ZM21 2H31V11H27V6H21ZM1 21H5V26H11V30H1ZM21 26H27V21H31V30H21Z",
    "M2 14H30V18H2ZM12 8H20V12H12ZM12 20H20V24H12Z",
  ],
  Relay: [
    "M1 12H9V20H1ZM23 12H31V20H23ZM8 14H24V18H8Z",
    "M16 3L22 16L16 29L10 16Z",
  ],
};
export function icon([base, accent, transform]: string[], size = 24) {
  return `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 32 32" fill-rule="evenodd"><path fill="currentColor" d="${base}"/><path fill="var(--footlight)" d="${accent}"/>${transform ? `<path data-rc-star="" transform="${transform}" fill="var(--footlight)" d="${star}"/>` : ""}</svg>`;
}
