module.exports = {
  // 切换当前使用的后端目标：
  // - 'cloud'：走当前云托管后端
  // - 'localDevtools'：微信开发者工具里调你本机 Docker / 本机服务
  // - 'localLan'：真机联调时调你电脑的局域网地址
  activeTarget: 'cloud',

  // 是否优先使用运行时手动保存到本地缓存里的地址：
  // - false：每次启动都以本文件的 activeTarget 为准，更适合固定开发配置
  // - true：优先读取本地缓存地址，适合你后续在运行时动态切换
  useStoredBaseUrl: false,

  targets: {
    cloud: {
      label: '云托管',
      baseUrl: 'https://poop-backend-234375-9-1316913482.sh.run.tcloudbase.com',
      cloudHosting: {
        env: 'fastapi-2gimmxud3d4ef3e5',
        service: 'poop-backend'
      }
    },

    localDevtools: {
      label: '本机开发',
      // 只适合微信开发者工具里调试；真机不能用 127.0.0.1 访问你的电脑
      baseUrl: 'http://127.0.0.1:8000',
      cloudHosting: {
        env: '',
        service: ''
      }
    },

    localLan: {
      label: '局域网开发',
      // 真机联调时，把下面地址改成你电脑在同一局域网下的 IP
      // 例如：http://192.168.1.23:8000
      baseUrl: 'http://192.168.1.23:8000',
      cloudHosting: {
        env: '',
        service: ''
      }
    }
  }
}
