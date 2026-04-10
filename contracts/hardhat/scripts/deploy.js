const hre = require('hardhat');

async function main() {
  console.log('Deploying contracts to', hre.network.name);
  
  // 部署 AgenticStrategy 合约
  const AgenticStrategy = await hre.ethers.getContractFactory('AgenticStrategy');
  const strategy = await AgenticStrategy.deploy();
  
  await strategy.waitForDeployment();
  
  const address = await strategy.getAddress();
  console.log('AgenticStrategy deployed to:', address);
  
  // 保存部署信息
  const deploymentInfo = {
    network: hre.network.name,
    chainId: hre.network.config.chainId,
    contractAddress: address,
    deployer: (await hre.ethers.getSigners())[0].address,
    timestamp: new Date().toISOString()
  };
  
  console.log('\nDeployment Info:');
  console.log(JSON.stringify(deploymentInfo, null, 2));
  
  // 验证合约 (如果在主网或测试网)
  if (hre.network.name !== 'hardhat') {
    console.log('\nWaiting for block confirmations...');
    await strategy.deploymentTransaction().wait(5);
    
    try {
      await hre.run('verify:verify', {
        address: address,
        constructorArguments: []
      });
      console.log('Contract verified successfully');
    } catch (error) {
      console.log('Verification failed:', error.message);
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
