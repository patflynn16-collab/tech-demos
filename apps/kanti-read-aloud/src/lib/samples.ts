/** Built-in example briefings. All text is invented sample copy. */
export interface SampleBriefing {
  id: string
  label: string
  text: string
}

export const SAMPLE_BRIEFINGS: SampleBriefing[] = [
  {
    id: "coffee-courier",
    label: "Coffee Courier headline",
    text:
      "Coffee Courier morning headline. Route seven is running twelve minutes ahead of schedule, with all espresso crates holding temperature. One rider reported a slow tire near the old mill bridge. Dispatch has a spare wheel staged at the north kiosk.",
  },
  {
    id: "fleet-dashboard",
    label: "Fleet Dashboard morning summary",
    text:
      "Good morning. Eighteen of twenty vehicles are on the road, and battery health across the fleet averages 91 percent. Van six goes in for brake service at 2 p.m. Charging bay three is still offline, so overnight rotation shifts to bays one and four. No weather delays are expected before the evening window.",
  },
  {
    id: "trail-conditions",
    label: "Trail conditions",
    text:
      "Trail conditions update. The ridge loop is clear and dry, with good visibility above the tree line. Expect soft mud on the creek crossing for about 200 meters. The south switchbacks reopen at noon after overnight maintenance. Carry water; the upper fountain is shut for the season.",
  },
]

/** Soft cap for the briefing editor, in characters. */
export const SOFT_CHAR_CAP = 600
