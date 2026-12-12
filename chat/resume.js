const target = 'https://chat.mbf.tools/'
try {
  const id = localStorage.getItem('supportChatUserId')
  const token = localStorage.getItem('supportChatToken')
  if (id && token) {
    const form = document.createElement('form')
    form.method = 'post'
    form.action = target + 'resume' + location.search
    for (const [name, value] of Object.entries({ id, token })) {
      const input = document.createElement('input')
      Object.assign(input, { type: 'hidden', name, value })
      form.append(input)
    }
    document.body.append(form)
    form.submit()
  } else location.replace(target + location.search + location.hash)
} catch {
  location.replace(target + location.search + location.hash)
}
