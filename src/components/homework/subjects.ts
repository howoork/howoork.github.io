import {
  BookOpen,
  BookText,
  Calculator,
  Dumbbell,
  FlaskConical,
  Globe,
  Hammer,
  Landmark,
  Languages,
  Leaf,
  Monitor,
  Music,
  NotebookPen,
  Palette,
  type LucideIcon,
} from 'lucide-react'

type SubjectStyle = { icon: LucideIcon; hue: number }

// Matched against the lowercase subject name from the sheet; first match wins.
const SUBJECTS: Array<[RegExp, SubjectStyle]> = [
  [/матем|алгеб|геометр/, { icon: Calculator, hue: 262 }],
  [/русск/, { icon: BookText, hue: 25 }],
  [/литер|чтени/, { icon: BookOpen, hue: 320 }],
  [/англ|немец|франц|иностр|язык/, { icon: Languages, hue: 200 }],
  [/истор|обществ/, { icon: Landmark, hue: 60 }],
  [/географ/, { icon: Globe, hue: 170 }],
  [/биолог|природ|окруж/, { icon: Leaf, hue: 140 }],
  [/физик|хими/, { icon: FlaskConical, hue: 290 }],
  [/информ/, { icon: Monitor, hue: 230 }],
  [/музык/, { icon: Music, hue: 350 }],
  [/изо|рисов|искусств/, { icon: Palette, hue: 10 }],
  [/физ.?ра|физкульт|физическ/, { icon: Dumbbell, hue: 110 }],
  [/технол|труд/, { icon: Hammer, hue: 45 }],
]

export function subjectStyle(subject: string): SubjectStyle {
  const name = subject.toLowerCase()
  const match = SUBJECTS.find(([pattern]) => pattern.test(name))
  if (match) return match[1]
  let hash = 0
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) % 360
  return { icon: NotebookPen, hue: hash }
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}
