import React, { useEffect, useRef } from "react";
export default function Landscape() {
  const ref = useRef();
  useEffect(() => {
    const c = ref.current.getContext("2d");
    let seed = 133;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    function box(x, y, w, h, color) {
      c.fillStyle = color;
      c.fillRect(Math.floor(x), Math.floor(y), w, h);
    }
    const sky = c.createLinearGradient(0, 0, 0, 78);
    ["#78cbdc", "#c0e6d8", "#ffe2ae", "#ffe0b0"].forEach((v, i) =>
      sky.addColorStop(i / 3, v),
    );
    box(0, 0, 480, 90, sky);
    for (let i = 0; i < 63; i++) {
      const x = rand() * 480,
        y = rand() * 39;
      box(x, y, 1, 1, "#fff9ec");
      if (i % 7 === 1) {
        box(x - 1, y, 3, 1, "white");
        box(x, y - 2, 1, 5, "white");
      }
    }
    for (let i = -13; i <= 13; i++) {
      const w = Math.round(Math.sqrt(178 - i * i));
      box(327 - w, 40 + i, w * 2, 1, "#fff3c9");
    }
    for (let i = 0; i < 17; i++) {
      const x = rand() * 490,
        y = 10 + rand() * 36;
      for (let k = 0; k < 9; k++)
        box(
          x + rand() * 32,
          y - rand() * 5,
          Math.floor(6 + rand() * 14),
          2,
          "#fff9d999",
        );
      box(x - 4, y + 2, 37, 1, "#fff9e699");
    }
    function ridge(points, color, rough = 1) {
      let noise = 0;
      for (let x = 0; x < 480; x++) {
        const i = points.findIndex((p) => p[0] > x),
          [a, b] = points[i - 1],
          [d, e] = points[i];
        noise = noise * 0.83 + (rand() - 0.5) * rough;
        box(x, b + ((e - b) * (x - a)) / (d - a) + noise, 1, 90, color);
      }
    }
    ridge(
      [
        [0, 45],
        [152, 26],
        [216, 59],
        [270, 30],
        [316, 56],
        [352, 41],
        [380, 52],
        [430, 22],
        [480, 42],
      ],
      "#a6cdb8",
      2,
    );
    ridge(
      [
        [0, 42],
        [200, 53],
        [244, 39],
        [313, 65],
        [370, 48],
        [407, 56],
        [480, 24],
      ],
      "#81bdb1",
      2,
    );
    ridge(
      [
        [0, 50],
        [180, 36],
        [280, 70],
        [317, 64],
        [389, 55],
        [480, 35],
      ],
      "#53a39b",
      1.7,
    );
    function pine(x, y, h, col) {
      box(x, y - h, 1, h, col);
      for (let i = 2; i < h * 0.88; i++) {
        const w = Math.floor(i * 0.21 * (1 - (i % 5) * 0.09) + rand());
        box(x - w, y - h + i, 1 + 2 * w, 1, col);
      }
    }
    for (let i = 0; i < 300; i++) {
      const x = rand() * 480;
      pine(x, 80 - 22 * Math.cos(x / 37), 5 + rand() * 11, "#307f7e");
    }
    ridge(
      [
        [0, 51],
        [210, 52],
        [305, 83],
        [357, 65],
        [411, 63],
        [480, 49],
      ],
      "#206567",
    );
    for (let i = 0; i < 110; i++) {
      const x = rand() * 480;
      pine(x, 89 - Math.abs(x - 319) * 0.19, 6 + rand() * 20, "#195357");
    }
    ridge(
      [
        [0, 58],
        [220, 73],
        [315, 94],
        [359, 68],
        [413, 65],
        [480, 54],
      ],
      "#123f49",
      2,
    );
    for (const [x, h] of [
      [466, 68],
      [449, 47],
      [440, 35],
      [478, 57],
      [229, 42],
      [206, 52],
      [347, 21],
    ])
      pine(x, 72, h, "#102f3c");
    for (let i = 0; i < 200; i++) {
      const x = 343 + rand() * 135;
      box(
        x,
        71 - (x - 343) * 0.09 + rand() * 9,
        Math.floor(rand() * 6) + 1,
        1,
        rand() < 0.4 ? "#48b296" : "#286e67",
      );
    }
    // Small explorer with a laptop
    const outline = "#102f3c",
      white = "#f7fff9",
      shade = "#bededa";
    function frame(x, y, w, h, color, r = 2) {
      box(x + r, y, w - r * 2, h, color);
      box(x, y + r, w, h - r * 2, color);
      box(x + 1, y + 1, w - 2, h - 2, color);
    }
    box(395, 24, 2, 11, outline);
    frame(393, 21, 6, 6, outline);
    box(394, 22, 4, 3, "#ffb57c");
    frame(374, 50, 29, 19, outline);
    frame(376, 52, 24, 15, shade);
    box(378, 53, 17, 11, white);
    frame(367, 31, 40, 24, outline, 4);
    frame(369, 33, 36, 20, shade, 3);
    frame(369, 33, 31, 18, white, 3);
    frame(364, 38, 5, 11, outline);
    frame(402, 38, 7, 11, outline);
    box(404, 40, 3, 7, shade);
    frame(370, 36, 27, 15, outline, 3);
    for (const x of [375, 387]) {
      box(x, 40, 3, 6, "#82f4ff");
      box(x, 40, 3, 2, "white");
    }
    frame(394, 58, 9, 11, outline);
    frame(396, 59, 5, 7, white);
    for (let i = 0; i < 14; i++) {
      let x = 354 + Math.floor(i / 3);
      box(x, 54 + i, 25, 1, outline);
      if (i > 0 && i < 13) box(x + 2, 54 + i, 21, 1, "#8fb6b7");
    }
    box(366, 59, 3, 3, white);
    box(359, 67, 34, 2, outline);
    for (let i = 0; i < 50; i++)
      box(
        346 + rand() * 130,
        71 + rand() * 19,
        1,
        2,
        rand() < 0.5 ? "#ffb956" : "#6ad5af",
      );
  }, []);
  return <canvas aria-hidden ref={ref} width="480" height="90" />;
}
