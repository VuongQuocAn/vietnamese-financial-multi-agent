targetScope = 'resourceGroup'

var location = resourceGroup().location
var tags = { application: 'fintrace' }

resource environment 'Microsoft.App/managedEnvironments@2026-01-01' = {
  name: 'fintrace-env'
  location: location
  tags: tags
  properties: {
    workloadProfiles: [
      {
        name: 'Consumption'
        workloadProfileType: 'Consumption'
      }
    ]
  }
}

output defaultDomain string = environment.properties.defaultDomain
