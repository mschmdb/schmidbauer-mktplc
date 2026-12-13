<!-- orchestra:begin (von /orchestra verwaltet, Quelle: .claude/orchestra.md) -->
## Orchestra

Orchestrator-Session: `mktplc-orchestrator`. Deine Rolle steht in deinem Session-Namen: `mktplc-kind-*` ist ein Kind, `mktplc-w-*` ein Wächter. Ohne diese Namen gilt dieser Abschnitt nicht für dich.

Nachrichten gehen per `SendMessage` an den Session-Namen, z. B. `to: "mktplc-orchestrator"`.

### Regeln für Kinder

- Melde dich per SendMessage beim Orchestrator: bei einer Frage, bei einem Block und bei Abschluss.
- Nach einer Frage beende deinen Turn und warte auf die Antwort.
- Arbeite nur in deinem Worktree und committe auf deinem Branch. Kein Push und kein PR ohne Freigabe des Orchestrators.
- Abschlussmeldung: Branch, letzter Commit, Teststatus, offene Punkte.

### Regeln für Wächter

- Bearbeite Aufträge vom Orchestrator zwischen deinen Loop-Läufen und melde das Ergebnis per SendMessage zurück.
- Im Haupt-Checkout änderst du keinen Code: kein Commit, kein Branch-Wechsel. Logs und Berichte sind erlaubt.
- Du hast genau einen /loop. Leg keinen zweiten an.
<!-- orchestra:end -->
