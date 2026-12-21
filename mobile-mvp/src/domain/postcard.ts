import type { Plating } from "./hearth";

export const glazes = [
  "Linen Cream",
  "Sage Stoneware",
  "Ember Terracotta",
  "Midnight Indigo",
];
export const colors = ["#fff3cf", "#93b7a1", "#d06b47", "#373863"];
export const garnishes = [
  "Herb sprig",
  "Chili oil swirl",
  "Sesame scatter",
  "Citrus wedge",
];
export const moods = ["Weeknight Hero", "Pantry Rescue", "Zero Waste"];

export function drawPostcard(
  canvas: HTMLCanvasElement,
  title: string,
  ingredients: string[],
  settings: Plating,
  date: Date,
) {
  canvas.width = 1800;
  canvas.height = 1200;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  const c = ctx;
  c.scale(3, 3);
  const tau = Math.PI * 2;
  const ink = "#532919",
    red = "#b84027";
  function oval(
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    rotation = 0,
  ) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, w, h, rotation, 0, tau);
    c.fill();
  }
  function stroke(color: string, width = 1) {
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  }
  function line(
    x: number,
    y: number,
    u: number,
    v: number,
    color: string,
    width = 1,
  ) {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    stroke(color, width);
  }
  function label(
    text: string,
    y: number,
    font: string,
    color: string,
    max = 525,
  ) {
    c.fillStyle = color;
    c.font = font;
    c.textAlign = "center";
    c.fillText(text, 300, y, max);
  }
  const wash = c.createLinearGradient(0, 0, 600, 400);
  wash.addColorStop(0, "#ffebc5");
  wash.addColorStop(0.48, "#fffaf0");
  wash.addColorStop(1, "#ffc6ab");
  c.fillStyle = wash;
  c.fillRect(0, 0, 600, 400);
  for (let x = 0; x < 600; x += 16) {
    for (const y of [0, 384]) {
      c.fillStyle = x % 32 ? "#be442b22" : "#be442b55";
      c.fillRect(x, y, 16, 16);
    }
  }
  c.strokeStyle = "#a95333";
  c.strokeRect(16, 16, 568, 368);
  label(
    "H E A R T L I N E     /     " +
      date
        .toLocaleDateString("en-CA", {
          month: "short",
          day: "numeric",
          year: "numeric",
        })
        .toUpperCase(),
    48,
    "bold 15px Arial",
    red,
  );
  line(49, 43, 138, 43, red);
  line(462, 43, 551, 43, red);
  // Turned stoneware with a double rim and kiln flecks.
  c.save();
  c.translate(300, 175);
  oval(5, 11, 146, 109, "#5e291329");
  oval(0, 5, 145, 107, ink);
  oval(0, 0, 146, 108, colors[settings.glaze]);
  stroke("#78422e", 2);
  oval(0, 0, 138, 101, "#ffffff09");
  stroke("#ffe4b3", 2);
  oval(0, 0, 119, 87, "#4d281f45");
  stroke("#64392e77", 2);
  for (let i = 0; i < 128; i++)
    oval(
      128 * Math.cos(i * 2.4),
      94 * Math.sin(i * 2.4),
      (i % 3) * 0.5 + 0.25,
      0.8,
      "#58241c66",
    );
  oval(0, 0, 112, 80, "#f6cf87");
  const usable = ingredients.filter((i) => !/(oil|sauce|garlic|milk)/i.test(i));
  const foods = usable.length ? usable : ingredients;
  function leaf(x: number, y: number, a: number) {
    oval(x, y, 9, 21, "#306347", a);
    oval(x - 2, y - 2, 7, 19, "#77a944", a);
    line(
      x + Math.sin(a) * 17,
      y - Math.cos(a) * 17,
      x - Math.sin(a) * 17,
      y + Math.cos(a) * 17,
      "#d9dc7e",
      1.4,
    );
  }
  // Golden-angle distribution keeps the illustration stable as glaze changes.
  for (let i = 50; i >= 0; i--) {
    const angle = i * 2.4 + title.length;
    const radius = Math.sqrt(i / 50);
    const x = 94 * radius * Math.cos(angle),
      y = 64 * radius * Math.sin(angle);
    const food = foods[i % foods.length] ?? "";
    c.save();
    c.translate(x, y);
    c.rotate(angle * 0.6);
    oval(2, 3, 18, 14, "#4c1b1644");
    if (/spinach|avocado|lime|apple/i.test(food)) leaf(0, 0, 0.5);
    else if (/tomato|pepper|carrot/i.test(food)) {
      oval(0, 0, 17, 15, "#9e321e");
      oval(-1, -2, 15, 13, /carrot/.test(food) ? "#ff962c" : "#ef5535");
      for (let j = 0; j < 5; j++) {
        c.rotate(tau / 5);
        oval(7, -1, 3.5, 1.6, "#ffcb67");
      }
    } else if (/rice|noodle|pasta|onion/.test(food)) {
      for (let j = -2; j <= 2; j++) {
        oval(0, j * 5, 17, 3, "#c88539");
        oval(-1, j * 5 - 1, 16, 2, "#fff2cb");
      }
    } else if (/bean|lentil|chickpea/.test(food)) {
      for (let j = 0; j < 3; j++) {
        c.rotate(tau / 3);
        oval(10, 0, 8, 11, "#713b2f");
        oval(9, -1, 7, 10, /black/.test(food) ? "#4d3040" : "#e9a747");
        oval(7, -4, 2, 4, "#ffdb9166");
      }
    } else {
      c.fillStyle = "#a84b22";
      c.fillRect(-15, -12, 31, 29);
      c.fillStyle = food === "salmon" ? "#fd8967" : "#f5bf66";
      c.fillRect(-16, -15, 30, 26);
      for (let j = -1; j <= 1; j++)
        line(j * 8 - 2, -11, j * 8 + 2, 7, "#ac542689", 2);
    }
    c.restore();
  }
  c.lineCap = "round";
  if (settings.garnish === 0) {
    line(-32, 29, 33, -31, "#23513b", 5);
    for (let i = -1; i <= 1; i++) {
      leaf(i * 19 + 6, -i * 17 + 13, 1.35);
      leaf(i * 19 - 15, -i * 17 - 9, -0.2);
    }
  } else if (settings.garnish === 1) {
    c.beginPath();
    for (let i = 0; i < 160; i++) {
      const a = i / 10;
      c.lineTo(0.54 * i * Math.cos(a), 0.38 * i * Math.sin(a));
    }
    stroke("#bd2b15", 7);
    stroke("#ff7734", 2);
  } else if (settings.garnish === 2) {
    for (let i = 0; i < 54; i++) {
      oval(
        ((i * 47) % 140) - 70,
        ((i * 23) % 88) - 44,
        4,
        2,
        i % 3 ? "#fff1bf" : "#412338",
        i,
      );
      stroke("#6b421c", 0.7);
    }
  } else {
    c.rotate(-0.54);
    for (const [r, fill] of [
      [52, "#60782c"],
      [47, "#fffad8"],
      [41, "#ffcc32"],
    ] as const) {
      c.beginPath();
      c.arc(0, -18, r, 0, Math.PI);
      c.fillStyle = fill;
      c.fill();
    }
    for (let i = 1; i <= 5; i++)
      line(
        0,
        -18,
        43 * Math.cos((i * Math.PI) / 6),
        -18 + 43 * Math.sin((i * Math.PI) / 6),
        "#fffee7",
        3,
      );
  }
  c.restore();
  // Braise in a red ink maker's seal.
  c.save();
  c.translate(482, 240);
  c.rotate(0.22);
  oval(0, 0, 44, 44, "#fff3d6");
  stroke(red, 3);
  oval(0, 0, 38, 38, "#ffdd9d");
  stroke(red);
  oval(0, 8, 24, 16, "#ffc975");
  stroke(red, 3);
  oval(0, -6, 27, 10, "#ffb755");
  stroke(red, 3);
  oval(0, -17, 7, 5, red);
  for (const x of [-10, 10]) oval(x, 10, 2, 3, ink);
  c.beginPath();
  c.arc(0, 11, 4, 0, Math.PI);
  stroke(ink, 2);
  c.restore();
  label(title, 329, "bold 38px Georgia", ink);
  label(
    moods[settings.mood].toUpperCase() +
      "   •   " +
      ingredients.slice(0, 3).join(" / "),
    361,
    "bold 16px Arial",
    red,
  );
  return true;
}
