using './main.bicep'

param location = readEnvironmentVariable('FINTRACE_REGION', 'eastasia')
param profile = readEnvironmentVariable('FINTRACE_PROFILE')
param enableAi = bool(readEnvironmentVariable('FINTRACE_ENABLE_AI'))
param apiImage = readEnvironmentVariable('FINTRACE_API_IMAGE')
param webImage = readEnvironmentVariable('FINTRACE_WEB_IMAGE')
param pullUser = readEnvironmentVariable('GHCR_PULL_USER')
param pullToken = readEnvironmentVariable('GHCR_READ_TOKEN')
param supabaseUrl = readEnvironmentVariable('SUPABASE_URL')
param publishableKey = readEnvironmentVariable('SUPABASE_PUBLISHABLE_KEY')
param serverKey = readEnvironmentVariable('FINTRACE_SUPABASE_SECRET_KEY')
param aiKey = readEnvironmentVariable('FINTRACE_AI_KEY')
