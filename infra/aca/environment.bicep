targetScope = 'resourceGroup'

var location = resourceGroup().location
var tags = { application: 'fintrace' }

resource environment 'Microsoft.App/managedEnvironments@2026-07-01' = {
  name: 'fintrace-env'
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
