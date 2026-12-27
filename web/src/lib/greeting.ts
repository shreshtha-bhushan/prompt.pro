export function greetingAt(hour: number): string {
  return hour < 12 ? "Good Morning" : hour < 18 ? "Good Afternoon" : "Good Evening"
}
