targetScope = 'resourceGroup'

@allowed(['Portfolio', 'DemoDay'])
param profile string
param enableAi bool
param apiImage string
param webImage string
param pullUser string
@secure()
param pullToken string
param supabaseUrl string
@secure()
param publishableKey string
@secure()
param serverKey string
@secure()
param aiKey string

var demo = profile == 'DemoDay'
var paid = enableAi
@allowed(['eastasia', 'malaysiawest'])
param location string = 'eastasia'
var suffix = location == 'malaysiawest' ? '-my' : ''
var site = 'https://fintrace-web${suffix}.${environment.properties.defaultDomain}'
var tags = { application: 'fintrace' }

resource environment 'Microsoft.App/managedEnvironments@2026-01-01' existing = {
  name: 'fintrace-env${suffix}'
}

// Every release starts with the frontend isolated. Open it only in the separate Open step.
var apps = [
  {
    name: 'fintrace-api${suffix}'
    image: apiImage
    port: 8000
    health: '/api/health'
    cpu: demo ? '1.5' : '0.75'
    memory: demo ? '3Gi' : '1.5Gi'
  }
  {
    name: 'fintrace-web${suffix}'
    image: webImage
    port: 3000
    health: '/readyz'
    cpu: demo ? '0.5' : '0.25'
    memory: demo ? '1Gi' : '0.5Gi'
  }
]

var apiEnv = concat([
  { name: 'FINTRACE_MODE', value: 'cloud' }
  { name: 'FINTRACE_PUBLIC_LIBRARY', value: '/state/library' }
  { name: 'DACNTT_CACHE_DIR', value: '/assets' }
  { name: 'WEB_ALLOWED_ORIGINS', value: site }
  { name: 'SUPABASE_URL', value: supabaseUrl }
  { name: 'SUPABASE_PUBLISHABLE_KEY', secretRef: 'supabase-public' }
  { name: 'FINTRACE_SUPABASE_SECRET_KEY', secretRef: 'supabase-server' }
  { name: 'FINTRACE_JOBS_ENABLED', value: (paid || demo) ? '1' : '0' }
  { name: 'FINTRACE_AI_ENABLED', value: paid ? '1' : '0' }
  { name: 'FINTRACE_MONTHLY_USD', value: '5' }
  { name: 'FINTRACE_PDF_MB', value: '20' }
  { name: 'DACNTT_OCR_CONCURRENCY', value: '4' }
], paid ? [{ name: 'OPENAI_API_KEY', secretRef: 'openai' }] : [])

var webEnv = [
  { name: 'BACKEND_URL', value: 'http://fintrace-api${suffix}' }
  { name: 'FINTRACE_SITE_URL', value: site }
  { name: 'NEXT_PUBLIC_FINTRACE_MODE', value: 'cloud' }
  { name: 'NEXT_PUBLIC_SUPABASE_URL', value: supabaseUrl }
  { name: 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', secretRef: 'supabase-public' }
]

resource app 'Microsoft.App/containerApps@2026-01-01' = [for (item, i) in apps: {
  name: item.name
  location: location
  tags: union(tags, { profile: profile }, i == 0 ? { aiKeyConfigured: aiKey != 'disabled' ? 'yes' : 'no' } : {})
  properties: {
    environmentId: environment.id
    workloadProfileName: 'Consumption'
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: {
        external: false
        allowInsecure: i == 0
        targetPort: item.port
        transport: 'auto'
      }
      registries: [
        {
          server: 'ghcr.io'
          username: pullUser
          passwordSecretRef: 'ghcr-read'
        }
      ]
      secrets: concat([
        { name: 'ghcr-read', value: pullToken }
        { name: 'supabase-public', value: publishableKey }
      ], i == 0 ? [{ name: 'supabase-server', value: serverKey }] : [],
         i == 0 ? [{ name: 'openai', value: aiKey }] : [])
    }
    template: {
      terminationGracePeriodSeconds: 60
      containers: [
        {
          name: item.name
          image: item.image
          env: i == 0 ? apiEnv : webEnv
          resources: {
            cpu: json(item.cpu)
            memory: item.memory
          }
          probes: [
            {
              type: 'Startup'
              tcpSocket: { port: item.port }
              periodSeconds: 5
              failureThreshold: 60
              timeoutSeconds: 3
            }
            {
              type: 'Readiness'
              httpGet: { path: item.health, port: item.port }
              periodSeconds: 5
              timeoutSeconds: 3
              failureThreshold: 6
            }
            {
              type: 'Liveness'
              tcpSocket: { port: item.port }
              periodSeconds: 30
              timeoutSeconds: 3
              failureThreshold: 3
            }
          ]
        }
      ]
      scale: {
        minReplicas: demo ? 1 : 0
        maxReplicas: 1
        cooldownPeriod: 300
      }
    }
  }
}]

output siteUrl string = site
