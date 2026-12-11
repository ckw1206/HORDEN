/**
 * `ui/admin/admin-panel` — the dev admin overlay's panel (`DECISIONS.md` D-541).
 *
 * It is drawn from an {@link AdminViewModel} and issues {@link AdminActions}; it holds no content
 * record and no live core object, and it renders nothing while closed except the MODIFIED RUN badge.
 * Dockable left or right, collapsible sections, a search box, and every control is a native
 * button, input or select, so the whole panel is keyboard-usable. Built on the kit's window,
 * button, toggle, tag and segmented classes.
 */

import { useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { ADMIN_CSS } from "./admin-css";
import { groupTunables } from "./filter";
import {
  ADMIN_OVERLAY_MARKER,
  type AdminActions,
  type AdminViewModel,
  type ReadoutView,
  type TunableView,
} from "./types";

/** What the panel subscribes to. */
export interface AdminSource {
  subscribe(listener: () => void): () => void;
  getSnapshot(): AdminViewModel;
}

/** The mounted component: it follows `source` and calls `actions`. */
export function AdminOverlay(props: {
  readonly source: AdminSource;
  readonly actions: AdminActions;
}) {
  const vm = useSyncExternalStore(props.source.subscribe, props.source.getSnapshot);
  return <AdminView vm={vm} actions={props.actions} />;
}

/** The pure view, for a static render in a test. */
export function AdminView({
  vm,
  actions,
}: {
  readonly vm: AdminViewModel;
  readonly actions: AdminActions;
}) {
  return (
    <div className="hz-v2 hz-admin-root" data-testid={ADMIN_OVERLAY_MARKER} data-open={vm.open}>
      <style>{ADMIN_CSS}</style>
      {vm.modified ? (
        <div
          className="hz-admin-badge"
          role="status"
          data-testid="admin-modified-badge"
          title={vm.modifiedReasons.join("; ")}
        >
          Modified run
        </div>
      ) : null}
      {vm.open ? <Panel vm={vm} actions={actions} /> : null}
    </div>
  );
}

function Panel({ vm, actions }: { readonly vm: AdminViewModel; readonly actions: AdminActions }) {
  const [query, setQuery] = useState("");
  const searching = query.trim() !== "";
  const open = (id: string, defaultOpen: boolean): boolean =>
    searching || (vm.sections[id] ?? defaultOpen);
  const groups = groupTunables(vm.tunables, query);
  const stop = (event: KeyboardEvent<HTMLDivElement>): void => {
    // Keys typed here never reach the game's gameplay listeners (the document); Escape closes.
    event.stopPropagation();
    if (event.key === "Escape") actions.setOpen(false);
  };
  return (
    <div
      className="hz-window hz-admin"
      data-dock={vm.dock}
      role="dialog"
      aria-label="Admin overlay"
      data-testid="admin-panel"
      onKeyDown={stop}
      onKeyUp={(e) => e.stopPropagation()}
    >
      <div className="hz-window-bar">
        <h1 className="hz-window-title">Admin</h1>
        <span title="Toggle key">
          <kbd className="hz-key" data-testid="admin-toggle-key">
            {vm.toggleKey}
          </kbd>
        </span>
        {vm.modified ? (
          <span className="hz-tag" data-kind="category" data-testid="admin-modified-tag">
            Modified run
          </span>
        ) : null}
        <button
          type="button"
          className="hz-btn"
          aria-label="Dock left"
          aria-pressed={vm.dock === "left"}
          onClick={() => actions.setDock("left")}
        >
          ◀
        </button>
        <button
          type="button"
          className="hz-btn"
          aria-label="Dock right"
          aria-pressed={vm.dock === "right"}
          onClick={() => actions.setDock("right")}
        >
          ▶
        </button>
        <button
          type="button"
          className="hz-btn"
          aria-label="Close admin overlay"
          onClick={() => actions.setOpen(false)}
          data-testid="admin-close"
        >
          ✕
        </button>
      </div>
      <div className="hz-admin-bar">
        <input
          type="search"
          className="hz-admin-search"
          placeholder="Search values (id, name, rule)"
          aria-label="Search values"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          data-testid="admin-search"
        />
        <button
          type="button"
          className="hz-toggle"
          aria-pressed={vm.flags.pauseWhileOpen}
          onClick={() => actions.setFlag("pauseWhileOpen", !vm.flags.pauseWhileOpen)}
          data-testid="admin-pause-toggle"
        >
          Pause while open: {vm.flags.pauseWhileOpen ? "ON" : "OFF"}
        </button>
        <button
          type="button"
          className="hz-btn"
          data-variant={vm.needsRestart ? "primary" : undefined}
          onClick={actions.restart}
          data-testid="admin-restart"
        >
          Restart run{vm.needsRestart ? " (needed)" : ""}
        </button>
        <button
          type="button"
          className="hz-btn"
          data-variant="danger"
          onClick={actions.resetAll}
          data-testid="admin-reset-all"
        >
          Reset all
        </button>
      </div>
      <div className="hz-admin-scroll">
        <Section id="readout" title="Live readout" open={open("readout", true)} actions={actions}>
          <Readout r={vm.readout} />
        </Section>
        <Section
          id="balance"
          title={`Balance (${vm.tunables.length})`}
          open={open("balance", true)}
          actions={actions}
          hint={`${vm.diff.length} changed`}
        >
          {groups.length === 0 ? <p>No value matches “{query}”.</p> : null}
          {groups.map((g) => (
            <Section
              key={g.group}
              id={`balance:${g.group}`}
              title={g.group}
              open={open(`balance:${g.group}`, false)}
              actions={actions}
              hint={`${g.count}${g.changed > 0 ? `, ${g.changed} changed` : ""}`}
              nested
            >
              {g.subs.map((s) => (
                <div key={s.sub}>
                  <h3 className="hz-admin-sub">{s.sub}</h3>
                  {s.rows.map((row) => (
                    <TunableRow key={row.id} row={row} actions={actions} />
                  ))}
                </div>
              ))}
            </Section>
          ))}
        </Section>
        <Section id="debug" title="Debug controls" open={open("debug", true)} actions={actions}>
          <Debug vm={vm} actions={actions} />
        </Section>
        <Section
          id="toggles"
          title="Content toggles (next run)"
          open={open("toggles", false)}
          actions={actions}
        >
          <Toggles vm={vm} actions={actions} query={query} />
        </Section>
        <Section id="presets" title="Presets" open={open("presets", false)} actions={actions}>
          <Presets vm={vm} actions={actions} />
        </Section>
        <Section
          id="diff"
          title={`Changes (${vm.diff.length})`}
          open={open("diff", false)}
          actions={actions}
        >
          {vm.diff.length === 0 ? (
            <p>Every value is the rulebook's.</p>
          ) : (
            <table className="hz-admin-diff" data-testid="admin-diff">
              <thead>
                <tr>
                  <th>Value</th>
                  <th>Rule</th>
                  <th>Default</th>
                  <th>Now</th>
                </tr>
              </thead>
              <tbody>
                {vm.diff.map((d) => (
                  <tr key={d.id}>
                    <td>
                      {d.sub}: {d.label}
                    </td>
                    <td>{d.rule}</td>
                    <td>{fmt(d.default)}</td>
                    <td>{fmt(d.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
        <Section id="log" title="Log" open={open("log", false)} actions={actions}>
          <ul className="hz-admin-log" aria-live="polite" data-testid="admin-log">
            {vm.log.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  );
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(4)));
}

function Section(props: {
  readonly id: string;
  readonly title: string;
  readonly open: boolean;
  readonly actions: AdminActions;
  readonly hint?: string;
  readonly nested?: boolean;
  readonly children: ReactNode;
}) {
  const bodyId = `admin-sec-${props.id.replace(/[^a-z0-9]/gi, "-")}`;
  return (
    <section
      className="hz-admin-section"
      data-testid={`admin-section-${props.id}`}
      data-nested={props.nested === true}
    >
      <h2>
        <button
          type="button"
          aria-expanded={props.open}
          aria-controls={bodyId}
          onClick={() => props.actions.setSectionOpen(props.id, !props.open)}
        >
          <span>{props.title}</span>
          <span>
            {props.hint === undefined ? "" : `${props.hint} `}
            {props.open ? "▾" : "▸"}
          </span>
        </button>
      </h2>
      {props.open ? (
        <div className="hz-admin-body" id={bodyId}>
          {props.children}
        </div>
      ) : null}
    </section>
  );
}

function NumberField(props: { readonly row: TunableView; readonly onCommit: (v: number) => void }) {
  const { row } = props;
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? fmt(row.value);
  const commit = (): void => {
    if (text === null) return;
    const n = Number(text);
    setText(null);
    if (Number.isFinite(n)) props.onCommit(n);
  };
  return (
    <input
      type="number"
      className="hz-admin-num"
      inputMode="decimal"
      min={row.min}
      max={row.max}
      step={row.step}
      value={shown}
      aria-label={`${row.sub} ${row.label}`}
      data-testid={`admin-input-${row.id}`}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
      }}
    />
  );
}

function TunableRow({
  row,
  actions,
}: {
  readonly row: TunableView;
  readonly actions: AdminActions;
}) {
  return (
    <div className="hz-admin-row" data-changed={row.changed} data-testid={`admin-row-${row.id}`}>
      <div className="name">
        <div>{row.label}</div>
        <div className="meta">
          <span className="hz-tag" data-effect={row.effect} data-pending={row.pending}>
            {row.effect}
            {row.pending ? " (restart)" : ""}
          </span>
          <span
            className="hz-tag"
            title={
              row.rangeRule === null ? "Safety range of the overlay" : `Range from ${row.rangeRule}`
            }
          >
            {row.rule}
          </span>
          <span>
            default {fmt(row.default)} · {fmt(row.min)} to {fmt(row.max)}
          </span>
        </div>
      </div>
      <div className="hz-admin-field">
        <NumberField row={row} onCommit={(v) => actions.setValue(row.id, v)} />
        <button
          type="button"
          className="hz-btn"
          disabled={!row.changed}
          aria-label={`Reset ${row.label}`}
          onClick={() => actions.resetValue(row.id)}
        >
          ↺
        </button>
      </div>
    </div>
  );
}

function Meter({
  value,
  cap,
  rule,
}: {
  readonly value: number;
  readonly cap: number;
  readonly rule: string;
}) {
  const pct = cap === 0 ? 0 : Math.min(100, (value / cap) * 100);
  return (
    <div
      className="hz-admin-meter"
      role="meter"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={cap}
      aria-label={`${value} of ${cap} (${rule})`}
      data-warn={pct >= 90}
    >
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

function Readout({ r }: { readonly r: ReadoutView }) {
  if (!r.live) return <p data-testid="admin-readout">No run is live.</p>;
  const rows: [string, string][] = [
    ["Tick", String(r.tick)],
    ["Run time", `${r.runTimeS.toFixed(1)} s`],
    ["Phase", r.phase],
    ["Seed", String(r.seed)],
    ["Mode / region / wave", `${r.mode} / ${r.region} / ${r.wave}`],
    ["Level", `${r.level} (${fmt(r.xp)}/${r.xpToNext})`],
    ["Health", `${fmt(r.hp)}/${fmt(r.hpMax)}`],
    ["Sim ms / frame", r.simMs.toFixed(2)],
    ["Frame ms", r.frameMs.toFixed(2)],
  ];
  return (
    <div data-testid="admin-readout">
      <dl className="hz-admin-readout">
        {rows.map(([k, v]) => (
          <div key={k} style={{ display: "contents" }}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p>
        Enemies {r.enemies}/{r.enemiesCap} (R-11.14)
      </p>
      <Meter value={r.enemies} cap={r.enemiesCap} rule="R-11.14" />
      <p>
        Pool {r.pooled}/{r.poolCap} (R-11.14)
      </p>
      <Meter value={r.pooled} cap={r.poolCap} rule="R-11.14" />
      <p>
        Projectiles {r.projectiles}/{r.projectilesCap} (R-11.14)
      </p>
      <Meter value={r.projectiles} cap={r.projectilesCap} rule="R-11.14" />
      <p>
        Summons {r.summons}/{r.summonsCap} (R-5.16) · Bosses {r.bossesAlive}
      </p>
    </div>
  );
}

function Picker(props: {
  readonly label: string;
  readonly options: readonly { id: string; label: string }[];
  readonly value: string;
  readonly onChange: (v: string) => void;
  readonly testId: string;
}) {
  return (
    <label>
      {props.label}{" "}
      <select
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        data-testid={props.testId}
      >
        {props.options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function Num({
  label,
  value,
  set,
  min,
  max,
  testId,
}: {
  readonly label: string;
  readonly value: number;
  readonly set: (n: number) => void;
  readonly min: number;
  readonly max: number;
  readonly testId: string;
}) {
  return (
    <label>
      {label}{" "}
      <input
        type="number"
        className="hz-admin-num"
        style={{ width: 64 }}
        min={min}
        max={max}
        value={value}
        onChange={(e) => set(Number(e.target.value))}
        data-testid={testId}
      />
    </label>
  );
}

type DebugTab = "player" | "skills" | "enemies" | "world" | "loot" | "run";
const DEBUG_TABS: readonly { readonly id: DebugTab; readonly label: string }[] = [
  { id: "player", label: "Player" },
  { id: "skills", label: "Skills" },
  { id: "enemies", label: "Enemies" },
  { id: "world", label: "World" },
  { id: "loot", label: "Loot" },
  { id: "run", label: "Next run" },
];

function Debug({ vm, actions }: { readonly vm: AdminViewModel; readonly actions: AdminActions }) {
  const [enemy, setEnemy] = useState(vm.options.enemies[0]?.id ?? "");
  const [count, setCount] = useState(10);
  const [dist, setDist] = useState(15);
  const [boss, setBoss] = useState(vm.options.bosses[0]?.id ?? "");
  const [skill, setSkill] = useState(vm.options.skills[0]?.id ?? "");
  const [xp, setXp] = useState(100);
  const [levels, setLevels] = useState(1);
  const [skillLevel, setSkillLevelValue] = useState(5);
  const [targetLevel, setTargetLevel] = useState(20);
  const [essence, setEssence] = useState(100);
  const [wave, setWave] = useState(3);
  const [time, setTime] = useState(300);
  const [seed, setSeed] = useState(1);
  const [tab, setTab] = useState<DebugTab>("player");
  const f = vm.flags;
  const flag = (name: "godMode" | "infiniteDash" | "freezeEnemies", label: string) => (
    <button
      type="button"
      className="hz-toggle"
      aria-pressed={f[name]}
      onClick={() => actions.setFlag(name, !f[name])}
      data-testid={`admin-flag-${name}`}
    >
      {label}: {f[name] ? "ON" : "OFF"}
    </button>
  );
  return (
    <>
      <div
        className="hz-seg"
        role="tablist"
        aria-label="Debug tools"
        data-testid="admin-debug-tabs"
      >
        {DEBUG_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-pressed={tab === t.id}
            onClick={() => setTab(t.id)}
            data-testid={`admin-tab-${t.id}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "player" && (
        <>
          <div className="hz-admin-grid">
            {flag("godMode", "God mode")}
            {flag("infiniteDash", "Infinite dash")}
            {flag("freezeEnemies", "Freeze enemies")}
          </div>
          <div className="hz-admin-grid">
            <Num
              label="Player level"
              value={targetLevel}
              set={setTargetLevel}
              min={1}
              max={50}
              testId="admin-target-level"
            />
            <button
              type="button"
              className="hz-btn"
              onClick={() => actions.setLevel(targetLevel)}
              data-testid="admin-set-level"
            >
              Set level
            </button>
            <button
              type="button"
              className="hz-btn"
              onClick={() => actions.setLevel(Math.max(1, vm.readout.level - 1))}
              data-testid="admin-level-down"
            >
              Level -1
            </button>
            <button
              type="button"
              className="hz-btn"
              onClick={() => actions.setLevel(vm.readout.level + 1)}
              data-testid="admin-level-up"
            >
              Level +1
            </button>
            <button
              type="button"
              className="hz-btn"
              onClick={actions.healFull}
              data-testid="admin-heal"
            >
              Heal to full
            </button>
          </div>
          <div className="hz-admin-grid">
            <Num label="XP" value={xp} set={setXp} min={0} max={100000} testId="admin-xp" />
            <button type="button" className="hz-btn" onClick={() => actions.grantXp(xp)}>
              Grant XP
            </button>
            <Num
              label="Levels"
              value={levels}
              set={setLevels}
              min={1}
              max={50}
              testId="admin-levels"
            />
            <button type="button" className="hz-btn" onClick={() => actions.grantLevels(levels)}>
              Grant levels
            </button>
          </div>
        </>
      )}
      {tab === "skills" && (
        <>
          <div className="hz-admin-grid">
            <Picker
              label="Skill"
              options={vm.options.skills}
              value={skill}
              onChange={setSkill}
              testId="admin-skill"
            />
            <button type="button" className="hz-btn" onClick={() => actions.grantSkill(skill)}>
              Grant
            </button>
            <button
              type="button"
              className="hz-btn"
              data-variant="primary"
              onClick={() => actions.learnSkill(skill)}
              data-testid="admin-learn-skill"
            >
              Learn (replaces if full)
            </button>
            <button type="button" className="hz-btn" onClick={() => actions.upgradeSkill(skill)}>
              Upgrade (+1)
            </button>
            <Num
              label="To level"
              value={skillLevel}
              set={setSkillLevelValue}
              min={1}
              max={5}
              testId="admin-skill-level"
            />
            <button
              type="button"
              className="hz-btn"
              onClick={() => actions.setSkillLevel(skill, skillLevel)}
              data-testid="admin-set-skill-level"
            >
              Set skill level
            </button>
            <button
              type="button"
              className="hz-btn"
              onClick={actions.maxAllSkills}
              data-testid="admin-max-all-skills"
            >
              Max all owned skills
            </button>
          </div>
        </>
      )}
      {tab === "enemies" && (
        <>
          <h3 className="hz-admin-sub">Spawn</h3>
          <div className="hz-admin-grid">
            <Picker
              label="Enemy"
              options={vm.options.enemies}
              value={enemy}
              onChange={setEnemy}
              testId="admin-spawn-enemy"
            />
            <Num
              label="N"
              value={count}
              set={setCount}
              min={1}
              max={250}
              testId="admin-spawn-count"
            />
            <Num label="m" value={dist} set={setDist} min={2} max={70} testId="admin-spawn-dist" />
            <button
              type="button"
              className="hz-btn"
              onClick={() => actions.spawn(enemy, count, dist)}
              data-testid="admin-spawn"
            >
              Spawn
            </button>
            <button
              type="button"
              className="hz-btn"
              onClick={actions.killAll}
              data-testid="admin-kill-all"
            >
              Kill all
            </button>
          </div>
          <div className="hz-admin-grid">
            <Picker
              label="Boss"
              options={vm.options.bosses}
              value={boss}
              onChange={setBoss}
              testId="admin-boss"
            />
            <button
              type="button"
              className="hz-btn"
              onClick={() => actions.spawnBoss(boss, dist)}
              data-testid="admin-spawn-boss"
            >
              Spawn boss
            </button>
          </div>
        </>
      )}
      {tab === "world" && (
        <>
          <div className="hz-admin-grid">
            <label>
              Time scale{" "}
              <input
                type="range"
                className="hz-slider"
                min={0.1}
                max={4}
                step={0.1}
                value={f.timeScale}
                onChange={(e) => actions.setTimeScale(Number(e.target.value))}
                aria-label="Time scale"
                data-testid="admin-timescale"
              />{" "}
              <span className="hz-slider-value">{f.timeScale.toFixed(1)}x</span>
            </label>
            <button
              type="button"
              className="hz-btn"
              onClick={() => actions.step(1)}
              data-testid="admin-step"
            >
              Step 1 tick
            </button>
            <button type="button" className="hz-btn" onClick={() => actions.step(10)}>
              Step 10
            </button>
          </div>
          <div className="hz-admin-grid">
            <Num label="Wave" value={wave} set={setWave} min={1} max={5} testId="admin-wave" />
            <button type="button" className="hz-btn" onClick={() => actions.jumpToWave(wave)}>
              Jump to wave
            </button>
            <Num
              label="Time (s)"
              value={time}
              set={setTime}
              min={0}
              max={7200}
              testId="admin-time"
            />
            <button type="button" className="hz-btn" onClick={() => actions.jumpToTime(time)}>
              Jump to time
            </button>
            <button
              type="button"
              className="hz-btn"
              onClick={actions.nextWave}
              data-testid="admin-next-wave"
            >
              Next wave
            </button>
          </div>
        </>
      )}
      {tab === "loot" && (
        <>
          <div className="hz-admin-grid">
            <Num
              label="Essence"
              value={essence}
              set={setEssence}
              min={0}
              max={100000}
              testId="admin-essence"
            />
            <button type="button" className="hz-btn" onClick={() => actions.giveEssence(essence)}>
              Give essence
            </button>
            <button type="button" className="hz-btn" onClick={actions.giveLoot}>
              Give loot and gold
            </button>
            <button
              type="button"
              className="hz-btn"
              onClick={actions.giveLodestone}
              data-testid="admin-give-lodestone"
            >
              Give Lodestone
            </button>
            <button
              type="button"
              className="hz-btn"
              onClick={actions.giveSigil}
              data-testid="admin-give-sigil"
            >
              Give Mending Sigil
            </button>
          </div>
        </>
      )}
      {tab === "run" && (
        <>
          <h3 className="hz-admin-sub">Next run</h3>
          <div className="hz-admin-grid">
            <Picker
              label="Class"
              options={[{ id: "", label: "(hub's choice)" }, ...vm.options.creatures]}
              value={vm.nextRun.creatureId ?? ""}
              onChange={(v) => actions.setNextRun({ creatureId: v === "" ? null : v })}
              testId="admin-next-class"
            />
            <Picker
              label="Map"
              options={[{ id: "", label: "(hub's choice)" }, ...vm.options.maps]}
              value={vm.nextRun.mapId ?? ""}
              onChange={(v) => actions.setNextRun({ mapId: v === "" ? null : v })}
              testId="admin-next-map"
            />
            <Picker
              label="Mode"
              options={[
                { id: "", label: "(hub's choice)" },
                { id: "classic", label: "Classic" },
                { id: "survival", label: "Survival" },
              ]}
              value={vm.nextRun.mode ?? ""}
              onChange={(v) =>
                actions.setNextRun({ mode: v === "" ? null : (v as "classic" | "survival") })
              }
              testId="admin-next-mode"
            />
          </div>
          <div className="hz-admin-grid">
            <Num
              label="Seed"
              value={seed}
              set={setSeed}
              min={0}
              max={4294967295}
              testId="admin-seed"
            />
            <button
              type="button"
              className="hz-btn"
              data-variant="primary"
              onClick={() => {
                actions.setNextRun({ seed });
                actions.restart();
              }}
              data-testid="admin-restart-seed"
            >
              Set seed and restart
            </button>
          </div>
        </>
      )}
    </>
  );
}

function Toggles({
  vm,
  actions,
  query,
}: {
  readonly vm: AdminViewModel;
  readonly actions: AdminActions;
  readonly query: string;
}) {
  const q = query.trim().toLowerCase();
  const kinds: [string, "enemies" | "skills" | "hazards" | "maps"][] = [
    ["Enemy archetypes", "enemies"],
    ["Skills (level-up offers)", "skills"],
    ["Hazards", "hazards"],
    ["Maps", "maps"],
  ];
  return (
    <>
      {kinds.map(([title, kind]) => (
        <div key={kind}>
          <h3 className="hz-admin-sub">{title}</h3>
          <div className="hz-admin-grid">
            {vm.toggles
              .filter(
                (t) =>
                  t.kind === kind &&
                  (q === "" || t.label.toLowerCase().includes(q) || t.id.includes(q)),
              )
              .map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="hz-toggle"
                  aria-pressed={t.enabled}
                  onClick={() => actions.setToggle(t.kind, t.id, !t.enabled)}
                  data-testid={`admin-toggle-${t.kind}-${t.id}`}
                >
                  {t.label}: {t.enabled ? "ON" : "OFF"}
                </button>
              ))}
          </div>
        </div>
      ))}
    </>
  );
}

function Presets({ vm, actions }: { readonly vm: AdminViewModel; readonly actions: AdminActions }) {
  const [name, setName] = useState("My preset");
  return (
    <>
      <div className="hz-admin-grid">
        <input
          className="hz-admin-search"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="Preset name"
          data-testid="admin-preset-name"
        />
        <button
          type="button"
          className="hz-btn"
          onClick={() => actions.savePreset(name)}
          data-testid="admin-preset-save"
        >
          Save in browser
        </button>
        <button
          type="button"
          className="hz-btn"
          data-variant="primary"
          onClick={() => actions.exportPreset(name)}
          data-testid="admin-export"
        >
          Export file
        </button>
        <label className="hz-btn">
          Import file
          <input
            type="file"
            accept="application/json,.json"
            style={{ display: "none" }}
            data-testid="admin-import"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file !== undefined) void file.text().then((t) => actions.importPreset(t));
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {vm.presets.length === 0 ? <p>No presets saved in this browser.</p> : null}
      {vm.presets.map((p) => (
        <div key={p.name} className="hz-admin-grid" data-testid={`admin-preset-${p.name}`}>
          <span>
            {p.name} ({p.changes} changed)
          </span>
          <button type="button" className="hz-btn" onClick={() => actions.loadPreset(p.name)}>
            Load
          </button>
          <button
            type="button"
            className="hz-btn"
            data-variant="danger"
            onClick={() => actions.deletePreset(p.name)}
          >
            Delete
          </button>
        </div>
      ))}
    </>
  );
}
