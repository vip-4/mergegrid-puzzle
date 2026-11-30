/* ==========================================================================
   MergeGrid — Game engine
   Vanilla ES2020, zero dependencies. Renders tiles as absolutely positioned
   elements with CSS transforms so moves animate without layout recalculation.
   ========================================================================== */

(function () {
  "use strict";

  var SIZE = 4;
  var WIN_VALUE = 2048;
  var STORAGE_KEY = "mergegrid-best";

  var boardEl = document.getElementById("board");
  if (!boardEl) return;

  var tileLayer = document.getElementById("tile-layer");
  var scoreEl = document.getElementById("score");
  var bestEl = document.getElementById("best-score");
  var statusEl = document.getElementById("game-status");
  var descEl = document.getElementById("board-description");
  var overlay = document.getElementById("game-overlay");
  var overlayTitle = document.getElementById("overlay-title");
  var overlayText = document.getElementById("overlay-text");
  var overlayBtn = document.getElementById("overlay-restart");

  var tiles = [];
  var nextId = 1;
  var score = 0;
  var best = 0;
  var over = false;
  var won = false;
  var keepPlaying = false;
  var busy = false;

  try {
    best = Number(localStorage.getItem(STORAGE_KEY)) || 0;
  } catch (e) {
    best = 0;
  }
  bestEl.textContent = String(best);

  /* ---------- Helpers ---------- */

  function emptyMatrix() {
    return Array.from({ length: SIZE }, function () {
      return Array(SIZE).fill(null);
    });
  }

  function occupied(row, col) {
    return tiles.some(function (t) {
      return t.row === row && t.col === col;
    });
  }

  function spawnTile() {
    var empty = [];
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        if (!occupied(r, c)) empty.push({ r: r, c: c });
      }
    }
    if (!empty.length) return false;

    var spot = empty[Math.floor(Math.random() * empty.length)];
    tiles.push({
      id: nextId++,
      value: Math.random() < 0.9 ? 2 : 4,
      row: spot.r,
      col: spot.c,
      isNew: true,
      merged: false
    });
    return true;
  }

  function positionFor(dir, lineIndex, slot) {
    if (dir === "left")  return { row: lineIndex, col: slot };
    if (dir === "right") return { row: lineIndex, col: SIZE - 1 - slot };
    if (dir === "up")    return { row: slot, col: lineIndex };
    return { row: SIZE - 1 - slot, col: lineIndex }; /* down */
  }

  function hasMoves() {
    if (tiles.length < SIZE * SIZE) return true;

    for (var i = 0; i < tiles.length; i++) {
      var t = tiles[i];
      var neighbours = [
        { r: t.row, c: t.col + 1 },
        { r: t.row + 1, c: t.col }
      ];
      for (var j = 0; j < neighbours.length; j++) {
        var n = neighbours[j];
        if (n.r >= SIZE || n.c >= SIZE) continue;
        var other = tiles.find(function (x) {
          return x.row === n.r && x.col === n.c;
        });
        if (other && other.value === t.value) return true;
      }
    }
    return false;
  }

  function describeBoard() {
    var matrix = emptyMatrix();
    tiles.forEach(function (t) {
      matrix[t.row][t.col] = t.value;
    });
    return "棋盘状态：" + matrix
      .map(function (row) {
        return row.map(function (v) {
          return v ? String(v) : "空";
        }).join("、");
      })
      .join("；");
  }

  function announce(message) {
    statusEl.textContent = "";
    window.setTimeout(function () {
      statusEl.textContent = message;
    }, 30);
    descEl.textContent = describeBoard();
  }

  function updateScore() {
    scoreEl.textContent = String(score);
    if (score > best) {
      best = score;
      bestEl.textContent = String(best);
      try {
        localStorage.setItem(STORAGE_KEY, String(best));
      } catch (e) {
        /* storage unavailable — keep in-memory value */
      }
    }
  }

  function render() {
    var seen = Object.create(null);

    tiles.forEach(function (t) {
      seen[t.id] = true;

      var el = tileLayer.querySelector('[data-id="' + t.id + '"]');
      if (!el) {
        el = document.createElement("div");
        el.className = "tile";
        el.dataset.id = String(t.id);
        tileLayer.appendChild(el);
      }

      el.textContent = String(t.value);
      el.style.setProperty("--row", String(t.row));
      el.style.setProperty("--col", String(t.col));

      var valueClass =
        t.value > WIN_VALUE ? "tile-super" :
        t.value === WIN_VALUE ? "tile-2048" :
        "tile-" + t.value;

      el.className =
        "tile " + valueClass +
        (t.isNew ? " is-new" : "") +
        (t.merged ? " is-merged" : "");

      if (t.isNew || t.merged) {
        (function (node, tile) {
          window.setTimeout(function () {
            node.classList.remove("is-new", "is-merged");
            tile.isNew = false;
            tile.merged = false;
          }, 340);
        })(el, t);
      }
    });

    Array.prototype.forEach.call(
      tileLayer.querySelectorAll(".tile"),
      function (el) {
        if (!seen[el.dataset.id]) el.remove();
      }
    );
  }

  function showOverlay(title, text, canContinue) {
    overlayTitle.textContent = title;
    overlayText.textContent = text;
    overlayBtn.textContent = canContinue ? "继续游戏" : "再来一局";
    overlayBtn.dataset.action = canContinue ? "continue" : "restart";
    overlay.hidden = false;
    overlayBtn.focus();
  }

  function reset() {
    tiles = [];
    score = 0;
    over = false;
    won = false;
    keepPlaying = false;
    busy = false;
    overlay.hidden = true;
    tileLayer.innerHTML = "";
    spawnTile();
    spawnTile();
    updateScore();
    render();
    announce("新游戏开始。" + describeBoard());
  }

  /* ---------- Core move ---------- */

  function move(dir) {
    if (busy || over) return;
    if (won && !keepPlaying) return;

    busy = true;

    var before = Object.create(null);
    tiles.forEach(function (t) {
      before[t.id] = { row: t.row, col: t.col, value: t.value };
    });

    var matrix = emptyMatrix();
    tiles.forEach(function (t) {
      matrix[t.row][t.col] = t;
    });

    var result = [];
    var gained = 0;

    for (var lineIndex = 0; lineIndex < SIZE; lineIndex++) {
      var line = [];
      for (var slot = 0; slot < SIZE; slot++) {
        var p = positionFor(dir, lineIndex, slot);
        line.push(matrix[p.row][p.col]);
      }

      var compressed = line.filter(Boolean);
      var out = [];

      for (var k = 0; k < compressed.length; k++) {
        var current = compressed[k];
        var next = compressed[k + 1];

        if (next && next.value === current.value) {
          var value = current.value * 2;
          gained += value;
          out.push({
            id: current.id,
            value: value,
            isNew: false,
            merged: true
          });
          k++;
          if (value === WIN_VALUE) won = true;
        } else {
          out.push({
            id: current.id,
            value: current.value,
            isNew: false,
            merged: false
          });
        }
      }

      while (out.length < SIZE) out.push(null);

      out.forEach(function (tile, slot) {
        if (!tile) return;
        var pos = positionFor(dir, lineIndex, slot);
        tile.row = pos.row;
        tile.col = pos.col;
        result.push(tile);
      });
    }

    var changed = result.length !== tiles.length;
    if (!changed) {
      for (var i = 0; i < result.length; i++) {
        var t = result[i];
        var old = before[t.id];
        if (!old || old.row !== t.row || old.col !== t.col || old.value !== t.value) {
          changed = true;
          break;
        }
      }
    }

    if (!changed) {
      busy = false;
      return;
    }

    tiles = result;
    score += gained;
    updateScore();
    spawnTile();
    render();

    window.setTimeout(function () {
      busy = false;
      if (won && !keepPlaying) {
        showOverlay("达成 2048！", "你合成了 2048。可以继续挑战更高的数字。", true);
        announce("达成 2048！当前得分 " + score + "。");
      } else if (!hasMoves()) {
        over = true;
        showOverlay("游戏结束", "棋盘已满，没有可移动的方块了。", false);
        announce("游戏结束。最终得分 " + score + "。" + describeBoard());
      } else {
        announce("当前得分 " + score + "。" + describeBoard());
      }
    }, 150);
  }

  /* ---------- Input: keyboard ---------- */

  var KEY_MAP = {
    ArrowUp: "up",
    ArrowDown: "down",
    ArrowLeft: "left",
    ArrowRight: "right",
    w: "up",
    a: "left",
    s: "down",
    d: "right"
  };

  document.addEventListener("keydown", function (event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;

    var target = event.target;
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;

    var dir = KEY_MAP[event.key] || KEY_MAP[String(event.key).toLowerCase()];
    if (dir) {
      event.preventDefault();
      move(dir);
    }
  });

  /* ---------- Input: touch ---------- */

  var touchStartX = 0;
  var touchStartY = 0;

  boardEl.addEventListener("touchstart", function (event) {
    var touch = event.changedTouches[0];
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
  }, { passive: true });

  boardEl.addEventListener("touchend", function (event) {
    var touch = event.changedTouches[0];
    var dx = touch.clientX - touchStartX;
    var dy = touch.clientY - touchStartY;

    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;

    if (Math.abs(dx) > Math.abs(dy)) {
      move(dx > 0 ? "right" : "left");
    } else {
      move(dy > 0 ? "down" : "up");
    }
  }, { passive: true });

  /* ---------- Input: on-screen controls ---------- */

  Array.prototype.forEach.call(
    document.querySelectorAll("[data-dir]"),
    function (button) {
      button.addEventListener("click", function () {
        move(button.dataset.dir);
      });
    }
  );

  document.getElementById("new-game").addEventListener("click", reset);

  overlayBtn.addEventListener("click", function () {
    if (overlayBtn.dataset.action === "continue") {
      keepPlaying = true;
      overlay.hidden = true;
      document.getElementById("new-game").focus();
    } else {
      reset();
      document.getElementById("new-game").focus();
    }
  });

  /* ---------- Start ---------- */
  reset();
})();
