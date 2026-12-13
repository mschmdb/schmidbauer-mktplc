<!--
  .claude/orchestra.md: Setup für den Skill /orchestra.

  Aufbau
  - Jeder Abschnitt beginnt mit "## <Titel>". Erlaubt sind: Orchestrator-Tick, Wächter <name>
    (beliebig oft), Regeln für Kinder, Regeln für Wächter.
  - Direkt unter einer Überschrift stehen Schlüssel als "schlüssel: wert", eine Zeile je Schlüssel.
    Die erste Leerzeile beendet den Schlüsselblock. Alles danach ist Prompt- oder Regeltext.
  - HTML-Kommentare wie dieser zählen nicht. Löschen ist erlaubt.
  - "ä" darf auch "ae" heißen (praefix, Waechter).

  Session-Namen (start_session erlaubt höchstens 24 Zeichen, a-z, 0-9, Bindestrich)
  - Orchestrator: <präfix>-orchestrator   (Session-Titel, ohne diese Grenze)
  - Wächter:      <präfix>-w-<name>
  - Kinder:       <präfix>-kind-<kurz>   (kurz = Jira-Key oder Kurztext, der Skill kürzt)
  ListAgents zeigt alle Sessions des Macs. Das Präfix trennt die Projekte.

  Takt: Minuten, die 60 teilen (5m, 15m, 30m), Stunden, die 24 teilen (2h, 12h), oder 1d.
  Der Skill gibt ihn an /loop weiter.
-->
# Orchestra

<!-- präfix: kurz, eindeutig auf diesem Mac, höchstens 12 Zeichen. -->
präfix: mein-repo
<!-- Modelle: Model-ID wie claude-sonnet-5-5. Weglassen heißt Subagent-Standardmodell.
     start_session nimmt nur Modelle bis zum Modell der Orchestrator-Session. -->
modell-kinder: claude-sonnet-5-5
modell-wächter: claude-sonnet-5-5

## Orchestrator-Tick

takt: 15m

Prüfe per ListAgents und `claude agents --json --all`, welche Kinder (`mein-repo-kind-*`) noch arbeiten.
Ist ein Kind idle und hat sich seit dem letzten Tick nicht gemeldet, frag es per SendMessage nach seinem Stand.
Meldet ein Kind Abschluss, schick dem Wächter `mein-repo-w-quality` einen Prüfauftrag für dessen Branch.
Starte im Tick keine neuen Sessions. Brauchst du eine, schlag sie dem User vor.

<!-- Ein Abschnitt je Wächter. Jeder Wächter bekommt eine eigene Session mit genau einem /loop.
     modell: überschreibt modell-wächter für diesen Wächter. -->
## Wächter quality

takt: 30m

Prüfe neue Commits auf den Branches der Kinder (`git branch --list '*mein-repo-kind-*'`) seit deinem letzten Lauf mit dem Skill codex-review.
Melde bestätigte Findings per SendMessage an `mein-repo-orchestrator`. Ohne neue Commits meldest du nichts.

## Regeln für Kinder

- Melde dich per SendMessage beim Orchestrator: bei einer Frage, bei einem Block und bei Abschluss.
- Nach einer Frage beende deinen Turn und warte auf die Antwort.
- Arbeite nur in deinem Worktree und committe auf deinem Branch. Kein Push und kein PR ohne Freigabe des Orchestrators.
- Abschlussmeldung: Branch, letzter Commit, Teststatus, offene Punkte.

## Regeln für Wächter

- Bearbeite Aufträge vom Orchestrator zwischen deinen Loop-Läufen und melde das Ergebnis per SendMessage zurück.
- Im Haupt-Checkout änderst du keinen Code: kein Commit, kein Branch-Wechsel. Logs und Berichte sind erlaubt.
- Du hast genau einen /loop. Leg keinen zweiten an.
