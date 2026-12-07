# Choose your path

CLI, Copilot agent, or SDK? Pick the right mode for your workflow.

---

## Three modes

### CLI mode

Follow the [Lemmings installation guide](installation.md) to link the fork's CLI, then run these commands in your project:

```bash
lemmings init
lemmings status
lemmings
```

**Use for:** Terminal workflows, automation scripts, CI/CD integration.

---

### Copilot agent mode

After `lemmings init`, select the **Lemmings** agent in VS Code or launch it in Copilot CLI. It reads the same `.squad/` directory.

```bash
copilot --agent lemmings
```

**Use for:** Conversational workflows, exploratory work, VS Code users.

---

### SDK mode

Write TypeScript code that spawns agents, routes work, and coordinates teams programmatically. Full access to Squad's internals.

```bash
npm install @bradygaster/squad-sdk
```

```typescript
import { Coordinator } from '@bradygaster/squad-sdk';

const coordinator = new Coordinator();
const result = await coordinator.route('Build a login page');
```

**Use for:** Building tools on Squad, custom integrations, advanced automation.

---

## Decision table

| **Your goal** | **Use** |
|---------------|---------|
| Try an initialized team | **Copilot agent** in the project directory |
| Work in the terminal | **CLI** |
| Work in VS Code | **Copilot agent** |
| Automate repetitive tasks | **CLI** or **SDK** |
| Build custom tooling | **SDK** |
| CI/CD integration | **CLI** or **SDK** |

---

## Can I use multiple modes?

Yes. Your `.squad/` directory is the source of truth. CLI, Copilot agent, and SDK all read and write the same files. You can switch between modes anytime.

Example workflow:
1. Use **Copilot agent** to form your team and do exploratory work
2. Use **CLI** (`lemmings watch`) to monitor issues in the background
3. Use **SDK** to build a custom deployment script that spawns agents

All three modes share the same memory and decisions.
