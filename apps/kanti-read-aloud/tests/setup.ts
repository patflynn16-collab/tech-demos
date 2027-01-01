import { GlobalRegistrator } from "@happy-dom/global-registrator"

GlobalRegistrator.register()

// React Testing Library drives React through act().
;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
