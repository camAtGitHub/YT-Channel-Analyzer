Node runs with a docker environment. Calling node locally results in the wrong version. 
To compile etc you need to run `docker run --network=host --rm  -v $(pwd):/mnt -v $(pwd)/.shrc:/root/.profile -ti node:22-alpine   /bin/sh -l` this will drop you into a node shell within docker with the correct volume mounted etc.
