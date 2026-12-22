import { useCallback } from 'react'
import type { AwsSettings } from '@shared/aws'
import { useRemote } from '../lib/remote'

const REGIONS = [
  'sa-east-1',
  'us-east-1',
  'us-east-2',
  'us-west-1',
  'us-west-2',
  'ca-central-1',
  'eu-west-1',
  'eu-west-2',
  'eu-central-1',
  'ap-southeast-1',
  'ap-southeast-2',
  'ap-northeast-1'
]

interface AwsFieldsetProps {
  className: string
  value: AwsSettings
  onChange: (value: AwsSettings) => void
}

/** Perfil e região, com os perfis que existem no computador. */
export function AwsFieldset({ className, value, onChange }: AwsFieldsetProps): React.JSX.Element {
  const profiles = useRemote(useCallback(() => window.devforge.aws.profiles(), []))
  return (
    <>
      <label className={className}>
        Perfil
        <select
          value={value.profile}
          onChange={(event) => onChange({ ...value, profile: event.target.value })}
        >
          <option value="">Padrão do computador</option>
          {profiles.data?.map((profile) => (
            <option key={profile}>{profile}</option>
          ))}
        </select>
      </label>
      <label className={className}>
        Região
        <select
          value={value.region}
          onChange={(event) => onChange({ ...value, region: event.target.value })}
        >
          {REGIONS.map((region) => (
            <option key={region}>{region}</option>
          ))}
        </select>
      </label>
    </>
  )
}
