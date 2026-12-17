targetScope = 'resourceGroup'

@allowed(['eastasia', 'malaysiawest'])
param location string = 'eastasia'
var tags = { application: 'fintrace' }

resource environment 'Microsoft.App/managedEnvironments@2026-07-01' = {
  name: location == 'malaysiawest' ? 'fintrace-env-my' : 'fintrace-env'
  location: location
  tags: tags
  properties: {
    environmentMode: 'WorkloadProfiles'
    workloadProfiles: [
      {
        name: 'Consumption'
        workloadProfileType: 'Consumption'
      }
    ]
  }
}

output defaultDomain string = environment.properties.defaultDomain
