import { Component, type ReactNode } from 'react'

export function Failure() {
  return (
    <main role="alert" className="mx-auto max-w-xl p-8">
      <h1 className="text-xl font-semibold">Unable to open this page</h1>
      <button className="mt-4 underline" onClick={() => window.location.reload()}>Reload</button>
    </main>
  )
}

export class ErrorBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? <Failure /> : this.props.children
  }
}
