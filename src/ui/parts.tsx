import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Info,
  type LucideIcon,
  Plus,
} from 'lucide-react'
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'
import type { Person } from '../shared/access'
import { useDesk } from './client'
import { paper } from './illustration'

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { to?: string }
export function Btn({ to, className = 'qa-b qa-linebtn', ...rest }: BtnProps) {
  const desk = useDesk()
  return (
    <button
      type="button"
      className={className}
      onClick={to ? () => desk.go(to) : undefined}
      {...rest}
    />
  )
}
export function Next({
  children,
  icon: Icon = ArrowRight,
  ...props
}: BtnProps & { icon?: LucideIcon }) {
  return (
    <Btn className="qa-b qa-action" {...props}>
      {children}
      <Icon />
    </Btn>
  )
}
export const Back = ({ children, ...props }: BtnProps) => (
  <Btn className="qa-back" {...props}>
    <ArrowLeft />
    {children}
  </Btn>
)
export const NewReview = ({ to = 'new' }: { to?: string }) => (
  <Btn to={to} className="qa-b qa-action">
    <Plus />
    <span>New review</span>
  </Btn>
)
export const Pair = ({
  title,
  sub,
  row = false,
}: {
  title: ReactNode
  sub?: ReactNode
  row?: boolean
}) => (
  <span className="qa-name">
    <span className={row ? 'qa-rowtitle' : 'qa-em'}>{title}</span>
    {sub && <span className={row ? 'qa-rowmeta' : 'qa-micro'}>{sub}</span>}
  </span>
)
export const Who = ({ actor, job, self }: { actor: Person; job?: string; self?: boolean }) => (
  <span className="qa-who">
    <span aria-hidden="true" className={'qa-avatar ' + (self ? 'qa-self' : '')}>
      {actor.name
        .split(/\s+/)
        .slice(-2)
        .map((s) => s[0])
        .join('')}
    </span>
    <Pair title={actor.name} sub={job} />
  </span>
)
export const Chevron = () => (
  <span className="qa-icon qa-smallchev">
    <ChevronRight />
  </span>
)
export function Card({
  icon = paper,
  title,
  sub,
  right,
  ...props
}: Omit<BtnProps, 'title'> & {
  title: ReactNode
  sub?: ReactNode
  icon?: ReactNode
  right?: ReactNode
}) {
  const body = (
    <>
      {icon}
      <Pair title={title} sub={sub} />
      {right}
    </>
  )
  return props.onClick || props.to ? (
    <Btn className="qa-cardrow" {...props}>
      {body}
      <Chevron />
    </Btn>
  ) : (
    <div className="qa-cardrow">{body}</div>
  )
}
export const BoxIcon = ({ icon: Icon, tone = 'grey' }: { icon: LucideIcon; tone?: string }) => (
  <span className={'qa-flexicon qa-' + tone + 'fill'}>
    <Icon />
  </span>
)
export const Work = ({
  label,
  sub,
  action,
  ...props
}: BtnProps & { label: string; sub?: string; action?: string }) => (
  <Btn className="qa-workrow" {...props}>
    <Pair title={label} sub={sub} row />
    {action ? (
      <span className="qa-work-link">
        {action}
        <ArrowRight />
      </span>
    ) : (
      <Chevron />
    )}
  </Btn>
)
export const Badge = ({ children, tone = 'grey' }: { children: ReactNode; tone?: string }) => (
  <span className={'qa-tag qa-' + tone + 'fill'}>{children}</span>
)
export const Note = ({
  children,
  icon: Icon = Info,
  tone = 'qa-dim',
}: {
  children: ReactNode
  icon?: LucideIcon
  tone?: string
}) => (
  <div className={'qa-note ' + tone}>
    <Icon />
    <span>{children}</span>
  </div>
)
export const Footer = ({ children, extra = false }: { children: ReactNode; extra?: boolean }) => (
  <div className={'qa-footer ' + (extra ? 'qa-extra' : 'qa-footline')}>{children}</div>
)
export const HomeTitle = ({
  children,
  action,
  context,
}: {
  children: ReactNode
  action?: ReactNode
  context?: string
}) => (
  <div className="qa-hometitle">
    <h1>{children}</h1>
    {context && <span className="qa-org">{context}</span>}
    {action}
  </div>
)
export const Title = ({
  children,
  action,
  sub,
}: {
  children: ReactNode
  action?: ReactNode
  sub?: ReactNode
}) => (
  <div className="qa-col">
    <div className="qa-title">
      <h1>{children}</h1>
      {action}
    </div>
    {sub && <span className="qa-hint">{sub}</span>}
  </div>
)
export const Section = ({ children, action }: { children: ReactNode; action?: ReactNode }) => (
  <div className="qa-sectiontitle">
    <h2>{children}</h2>
    {action}
  </div>
)
export const Screen = ({ children, wide = false }: { children: ReactNode; wide?: boolean }) => (
  <main className={'qa-overview qa-standards qa-arrive ' + (wide ? '' : 'qa-compactpage')}>
    {children}
  </main>
)
export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  // biome-ignore lint/a11y/noLabelWithoutControl: the input, select or textarea is passed as the child
  <label className="qa-label">
    {label}
    {children}
  </label>
)
export const Input = ({
  label,
  set,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> & {
  label: string
  set: (s: string) => void
}) => (
  <Field label={label}>
    <input type="text" maxLength={200} {...props} onChange={(e) => set(e.target.value)} />
  </Field>
)
export const Tick = ({
  children,
  checked,
  set,
  disabled,
}: {
  children: ReactNode
  checked: boolean
  set: (s: boolean) => void
  disabled?: boolean
}) => (
  <label className="ky-tick">
    <input
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={(e) => set(e.target.checked)}
    />
    {children}
  </label>
)
export type Choice = { id: string; name: string }
export function Select({
  value,
  set,
  choices,
  label,
  placeholder,
  disabled,
  bare = false,
}: {
  label: string
  value: string
  set: (s: string) => void
  choices: Choice[]
  placeholder?: string
  disabled?: boolean
  bare?: boolean
}) {
  const control = (
    <span className="qa-select">
      <select
        disabled={disabled}
        value={value}
        aria-label={label}
        onChange={(e) => set(e.target.value)}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {choices.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <ChevronDown />
    </span>
  )
  return bare ? control : <Field label={label}>{control}</Field>
}
export function date(value: string) {
  return new Date(value + 'T12:00:00').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}
export const options = (labels: string[]) => labels.map((name) => ({ id: name, name }))
