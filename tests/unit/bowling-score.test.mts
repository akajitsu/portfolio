// Unit tests for ten-pin scoring (src/explore/planets/game/bowling/score.ts) — run with: npm test
const { scoreCard, progress, callBall } = await import("../../src/explore/planets/game/bowling/score.ts");

let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const total = (rolls: number[]) => scoreCard(rolls).total;

check("perfect game is 300", total(Array(12).fill(10)) === 300, String(total(Array(12).fill(10))));
check("all gutters is 0", total(Array(20).fill(0)) === 0);
check("all nines (9-0) is 90", total(Array(10).fill([9, 0]).flat()) === 90);
check("all 5/5 spares with a 5 bonus is 150", total(Array(21).fill(5)) === 150, String(total(Array(21).fill(5))));
// A known game: X 7/ 9- X -8 8/ -6 X X X81 → 167
const known = [10, 7, 3, 9, 0, 10, 0, 8, 8, 2, 0, 6, 10, 10, 10, 8, 1];
check("a known card adds up to 167", total(known) === 167, String(total(known)));
const card = scoreCard(known).frames;
check("marks: strike, spare, miss", card[0].marks.join("") === "X" && card[1].marks.join("") === "7/" && card[2].marks.join("") === "9-", JSON.stringify(card.slice(0, 3).map((f) => f.marks)));
check("tenth-frame marks X81", card[9].marks.join("") === "X81", card[9].marks.join(""));
check("running totals", card[0].total === 20 && card[1].total === 39 && card[2].total === 48, JSON.stringify(card.map((f) => f.total)));

// Pending bonuses: a strike's total waits for two more balls.
check("a strike's total waits", scoreCard([10]).frames[0].total === null && scoreCard([10, 3]).frames[0].total === null && scoreCard([10, 3, 4]).frames[0].total === 17);
check("a spare's total waits one ball", scoreCard([6, 4]).frames[0].total === null && scoreCard([6, 4, 5]).frames[0].total === 15);

// Progress through frames.
const p0 = progress([]);
check("starts at frame 1, ball 1, fresh rack", p0.frame === 0 && p0.ball === 0 && p0.fresh && p0.standing === 10);
const p1 = progress([7]);
check("after 7: ball 2 with 3 standing", p1.frame === 0 && p1.ball === 1 && !p1.fresh && p1.standing === 3);
const p2 = progress([10]);
check("after a strike: next frame, fresh", p2.frame === 1 && p2.ball === 0 && p2.fresh);
const tenth = Array(18).fill(0);
check("tenth frame open ends the game", progress([...tenth, 3, 4]).over);
check("tenth frame spare gets a third ball, fresh", (() => { const p = progress([...tenth, 3, 7]); return p.ball === 2 && p.fresh && !p.over; })());
check("tenth frame strike then 4: third ball with 6 standing", (() => { const p = progress([...tenth, 10, 4]); return p.ball === 2 && !p.fresh && p.standing === 6; })());
check("tenth frame X X: third ball fresh", (() => { const p = progress([...tenth, 10, 10]); return p.ball === 2 && p.fresh; })());
check("tenth frame three balls ends it", progress([...tenth, 10, 10, 10]).over);
check("tenth-frame strike then spare marks X4/", scoreCard([...tenth, 10, 4, 6]).frames[9].marks.join("") === "X4/", scoreCard([...tenth, 10, 4, 6]).frames[9].marks.join(""));

check("calls", callBall(10, 10, true, false) === "Strike!" && callBall(3, 3, false, false) === "Spare!" && callBall(0, 10, true, true) === "Gutter ball" && callBall(7, 10, true, false) === "7 pins");

console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);
