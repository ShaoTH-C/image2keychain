import { read } from './core/picture.js'
import { maker } from './core/keychain.js'

let make = null

onmessage = ({ data }) => {
  if (data.picture) {
    const { data: rgba, width, height } = data.picture
    make = maker(read(rgba, width, height))
    return
  }
  try {
    postMessage({ id: data.id, result: make(data.options) })
  } catch (e) {
    postMessage({ id: data.id, error: e.message })
  }
}
